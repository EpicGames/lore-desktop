// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lore } from "@lore-vcs/sdk";
import { LoreEventTag, LoreLogLevel } from "@lore-vcs/sdk/types/enums";
import { buildLoreGlobalArgs } from "@shared/invoke";
import { ipcEvent } from "@shared/ipcEvents";
import { stripLocationSuffix, stripVariantSuffix } from "@shared/loreErrors";
import { isCallerRelevantEvent } from "@shared/loreLogRelevance";
import { isCancellable, mutatesCredentials } from "@shared/loreWorker";
import { app, type WebContents } from "electron";
import log from "electron-log";

import {
  formatLoreError,
  formatLoreThrow,
  isErrorEvent,
  summarizeArgs,
  type LoreErrorContext,
} from "./loreErrorLog";
import { createLoreEventBatcher } from "./loreEventBatcher";
import { enforceLoreInvokePolicy } from "./loreInvokePolicy";
import {
  cancel,
  recycleWorkers,
  runInWorker,
  warmupLoreWorker,
} from "./loreWorkerManager";
import { redactLoreEvent } from "./redactLoreEvent";
import { resolveRepositoryPathArgs } from "./repositoryPathArgs";
import { cleanupViewFile, writeViewFile } from "./viewFile";
import { beginCloneAttempt, endCloneAttempt } from "../fs/cloneTargets";
import {
  admitAfterLoreSuccess,
  claimParentCapability,
} from "../fs/repositoryRegistry";
import { getTmpFilesDir } from "../fs/tmpFilesDir";
import { describeLoreCall, isLoreCommandName } from "../lore-allowlist";
import { broadCastEventToViews } from "../utils/broadcastEventToViews";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type {
  InvokeArguments,
  IpcLoreEventBatch,
  LoreInvokeResult,
} from "@shared/invoke";

// Prevent dead/torn-down renderer from aborting the caller.
function safeSend(
  target: WebContents,
  channel: ipcEvent,
  payload: IpcLoreEventBatch
) {
  if (target.isDestroyed()) return;
  try {
    target.send(channel, payload);
  } catch (err) {
    log.warn("Failed to send lore:event to a renderer", {
      commandId: payload.commandId,
      err,
    });
  }
}

// Retries share the same owner so cleanup authority is consistent.
function cloneOwnerOf(args: InvokeArguments): string {
  const owner = (args.metadata as { cloneOwner?: unknown } | undefined)
    ?.cloneOwner;
  return typeof owner === "string" && owner ? owner : args.commandId;
}

export function initLoreIPC(
  ipcMain: Electron.IpcMain,
  getBroadcastingViews: () => WebContents[],
  // The repository main has loaded, "" when it has none. Required: it is the
  // only root a repository-pinned command may touch, so an omitted getter
  // would silently fall back to trusting the renderer's path.
  getLoadedRepositoryRoot: () => string,
  onCommandStart?: (args: InvokeArguments) => void,
  onCommandEnd?: (commandId: string) => void,
  onCommandEvents?: (commandId: string, events: LoreEvent[]) => void
) {
  lore.logConfigure({
    file: true,
    fileMaxCount: 7,
    fileRolling: true,
    filePrefix: "lore-desktop",
    filePath: app.getPath("logs"),
    level: LoreLogLevel.INFO,
    // Use defaults from Lore
    categories: 0,
    fileMaxSize: 0,
  });

  const broadcast = broadCastEventToViews(getBroadcastingViews);
  ipcMain.handle(
    ipcEvent.LORE_INVOKE,
    async (event, rawArgs: InvokeArguments): Promise<LoreInvokeResult> => {
      // Policy check before anything starts: refused calls run nothing.
      if (!isLoreCommandName(rawArgs.loreLibCall)) {
        log.warn(
          `Refused lore invoke: ${describeLoreCall(rawArgs.loreLibCall)} is not an allowed command`
        );
        throw new Error("Invalid lore method");
      }
      const loreLibCall = rawArgs.loreLibCall;

      // Confine repository and paths to main's roots before dispatch.
      let args: InvokeArguments;
      try {
        const loadedRoot = getLoadedRepositoryRoot();
        const policed = enforceLoreInvokePolicy(rawArgs, loadedRoot);
        args = await resolveRepositoryPathArgs(policed, {
          repositoryRoot: loadedRoot,
          tempRoot: getTmpFilesDir(),
        });
      } catch (refusal) {
        const reason =
          refusal instanceof Error ? refusal.message : String(refusal);
        log.warn(`Refused lore invoke: ${JSON.stringify(reason)}`);
        throw refusal;
      }

      broadcast<InvokeArguments>(ipcEvent.LORE_INVOKE, args);
      onCommandStart?.(args);

      log.info(`Invoke into Lore (${args.loreLibCall})`);

      // Serialize args only once, on first error.
      let cachedArgsSummary: string | undefined;
      const errorContext = (): LoreErrorContext => {
        cachedArgsSummary ??= summarizeArgs(args.loreLibArgs);
        return {
          commandId: args.commandId,
          loreLibCall: args.loreLibCall,
          argsSummary: cachedArgsSummary,
        };
      };

      // Synthesize from terminal events; no buffering.
      let status = 1;
      let errorInnerMessage: string | undefined;
      let errorLogMessage: string | undefined;
      let cancelled = false;

      // Cache senderId before async operations.
      const senderId = event.sender.id;

      // Caller gets filtered events; console gets unfiltered batch.
      const batcher = createLoreEventBatcher((events) => {
        // Record for console replay when expanded.
        onCommandEvents?.(args.commandId, events);

        const callerEvents = events.filter(isCallerRelevantEvent);
        if (callerEvents.length > 0) {
          safeSend(event.sender, ipcEvent.LORE_EVENT, {
            commandId: args.commandId,
            events: callerEvents,
            ...(args.metadata ? { metadata: args.metadata } : {}),
          });
        }
        for (const view of getBroadcastingViews()) {
          if (view.id !== senderId) {
            safeSend(view, ipcEvent.LORE_EVENT, {
              commandId: args.commandId,
              events,
              ...(args.metadata ? { metadata: args.metadata } : {}),
            });
          }
        }
      });

      // Single funnel for both in-process and worker paths.
      const deliver = (loreEvent: LoreEvent) => {
        // Cheap per-event gate; only error-type events do any logging work.
        if (isErrorEvent(loreEvent)) {
          log.error(formatLoreError(errorContext(), loreEvent));
        }
        batcher.push(redactLoreEvent(loreEvent));
      };

      // Register before writing; registration authorizes cleanup.
      const isClone = args.loreLibCall === "repositoryClone";
      const cloneOwner = isClone ? cloneOwnerOf(args) : "";
      const cloneRefusal = isClone
        ? beginCloneAttempt(args.repositoryPath, cloneOwner)
        : undefined;
      // Decided at start: only a target in a folder the user picked in main's
      // dialog is registered when the clone or create succeeds.
      const heldParentCapability =
        (isClone && !cloneRefusal) || args.loreLibCall === "repositoryCreate"
          ? claimParentCapability(args.repositoryPath)
          : false;

      // Track so finally cleans up exactly what was written.
      let viewFilePath: string | undefined;

      try {
        // Strip renderer-controlled globals before dispatch.
        if (args.loreLibArgs && typeof args.loreLibArgs === "object") {
          const loreLibArgs = args.loreLibArgs as Record<string, unknown>;
          delete loreLibArgs.view;
          delete loreLibArgs.prefetch;
          delete loreLibArgs.sharedStorePath;
          // Omitted means "leave alone"; empty array means "write empty file".
          if (args.viewRules !== undefined) {
            viewFilePath = await writeViewFile(args.viewRules);
            loreLibArgs.view = viewFilePath;
          }
        }

        if (cloneRefusal) {
          errorLogMessage = cloneRefusal;
        } else if (isCancellable(args)) {
          // Run cancellable calls in a worker so they can be killed on quit.
          const result = await runInWorker(args, deliver);
          status = result.status;
          errorLogMessage = result.errorMessage;
          cancelled = Boolean(result.cancelled);
        } else {
          const iterable = lore[loreLibCall](buildLoreGlobalArgs(args), {
            // @ts-expect-error TS interpolation loreLib methods that not always have args
            ...args.loreLibArgs,
          }).asyncIter();

          for await (const loreEvent of iterable) {
            deliver(loreEvent);
            // Capture terminal status & error from the relevant events.
            if (loreEvent.tag === LoreEventTag.COMPLETE) {
              status = loreEvent.data.status;
            } else if (loreEvent.tag === LoreEventTag.ERROR) {
              errorInnerMessage = loreEvent.data.errorInner;
            } else if (
              loreEvent.tag === LoreEventTag.LOG &&
              loreEvent.data.level === LoreLogLevel.ERROR
            ) {
              errorLogMessage = stripLocationSuffix(
                stripVariantSuffix(loreEvent.data.message)
              );
            }
          }
        }
      } catch (error) {
        // Stream ended abnormally; log for diagnosis.
        log.error(formatLoreThrow(errorContext(), error));
      } finally {
        // Recycle on credential changes even if command failed.
        if (mutatesCredentials(args)) recycleWorkers();
        // Flush before LORE_INVOKE_END so renderer can drop per-command buffers.
        batcher.flush();
        broadcast<InvokeArguments>(ipcEvent.LORE_INVOKE_END, args);
        onCommandEnd?.(args.commandId);
        await cleanupViewFile(viewFilePath);
      }

      if (isClone && !cloneRefusal) {
        endCloneAttempt(
          args.repositoryPath,
          cloneOwner,
          status === 0 && !cancelled
        );
      }
      if (status === 0 && !cancelled) {
        admitAfterLoreSuccess(
          args.loreLibCall,
          args.repositoryPath,
          heldParentCapability
        );
      }

      // Prefer ERROR LOG over ERROR.errorInner.
      const errorMessage = errorLogMessage ?? errorInnerMessage;
      return { status, errorMessage, ...(cancelled ? { cancelled } : {}) };
    }
  );

  // Only worker commands are cancellable; writes never run in a worker.
  ipcMain.on(ipcEvent.LORE_INVOKE_CANCEL, (_event, commandId: string) => {
    cancel(commandId);
  });

  // Warm up shared worker to avoid startup cost on first command.
  warmupLoreWorker();
}

export function shutdownLoreIPC() {
  try {
    lore.shutdown();
  } catch (e) {
    log.error("Error during Lore shutdown:", e);
  }
}
