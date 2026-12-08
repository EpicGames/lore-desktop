// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { randomUUID } from "crypto";

import { lore } from "@lore-vcs/sdk";
import { ipcEvent } from "@shared/ipcEvents";

import { createCommandTimeline } from "./commandTimeline";
import { createGrantConfirmer, defaultShowMessageBox } from "./confirmGrant";
import { createHandleRegistry } from "./handleRegistry";
import { createJournal, journalFileNameFor, pruneJournals } from "./journal";
import { createObservability } from "./observability";
import {
  initObservabilityRecordIPC,
  shutdownObservabilityRecordIPC,
} from "./recordIPC";
import { createRepositoryContextStore } from "./repositoryContext";
import { createSharedStoreLookup } from "./sharedStore";
import {
  loadConsentState,
  parseConsentChoice,
  saveConsentChoice,
} from "../database/consentStore";
import { readActiveViewRules } from "../fs/readActiveViewRules";

import type { HandleRegistry } from "./handleRegistry";
import type { ViewScope } from "./types";
import type {
  ObservabilityConsentChoice,
  ObservabilityConsentSetResult,
} from "@shared/observability";

type CommandTimeline = ReturnType<typeof createCommandTimeline>;

export interface CommandObservability {
  timeline: CommandTimeline;
  handles: HandleRegistry;
}

type Log = { warn(...a: unknown[]): void };

const HANDLED_CHANNELS = [
  ipcEvent.OBSERVABILITY_CAPABILITIES,
  ipcEvent.OBSERVABILITY_CONSENT_GET,
  ipcEvent.OBSERVABILITY_CONSENT_SET,
] as const;

async function viewScopeOf(root: string): Promise<ViewScope> {
  try {
    const view = await readActiveViewRules(root);
    if (view.status === "absent") return "full";
    if (view.status === "read") return view.rules.length ? "partial" : "full";
    return "unknown";
  } catch {
    return "unknown";
  }
}

export function createObservabilityRuntime(opts: {
  logsDir: string;
  log: Log;
  confirmGrant?: () => Promise<boolean>;
}) {
  const { log } = opts;
  const confirmGrant =
    opts.confirmGrant ??
    createGrantConfirmer({ showMessageBox: defaultShowMessageBox }).confirm;
  const journalFileName = journalFileNameFor(process.pid);
  try {
    pruneJournals(opts.logsDir, journalFileName);
  } catch (err) {
    log.warn("[observability] journal pruning failed", err);
  }
  const journal = createJournal({
    dir: opts.logsDir,
    fileName: journalFileName,
  });
  const handles = createHandleRegistry();
  const ctx = createRepositoryContextStore();
  const shared = createSharedStoreLookup({
    sdk: lore,
    log,
    correlationId: () => randomUUID(),
  });

  // Off until initIPC reads the stored choice: the database opens after the
  // runtime is built, and nothing may leave the machine before consent is known.
  let consentGranted = false;
  const observability = createObservability({
    journal,
    isConsentGranted: () => consentGranted,
    log,
  });

  const timeline = createCommandTimeline({
    emit: (record) => observability.record(record),
    now: () => performance.timeOrigin + performance.now(),
    nowIso: () => new Date().toISOString(),
    context: (root) => ({ ...ctx.get(root), sharedStore: shared.useOf(root) }),
    sharedStorePathOf: shared.storePathOf,
    handles,
    schedule: (fn, ms) => {
      const timer = setTimeout(fn, ms);
      // A pending record must not keep main alive at quit.
      timer.unref?.();
      return () => clearTimeout(timer);
    },
  });

  let ipc: Electron.IpcMain | undefined;

  function applyConsent(granted: boolean): void {
    consentGranted = granted;
    // Synchronous, so turning sharing off stops the next record.
    observability.setConsent(granted);
  }

  function trySave(choice: ObservabilityConsentChoice): boolean {
    try {
      saveConsentChoice(choice);
      return true;
    } catch (err) {
      log.warn("[observability] could not save the consent choice", err);
      return false;
    }
  }

  // An unreadable store cannot confirm the save, so it reports saved: false.
  function consentResult(saved: boolean): ObservabilityConsentSetResult {
    try {
      return { state: loadConsentState(), saved };
    } catch (err) {
      log.warn("[observability] could not read the consent choice", err);
      return { state: { needsPrompt: true }, saved: false };
    }
  }

  // Bumped by every deny, so a grant whose dialog was open when the user
  // turned sharing off cannot turn it back on.
  let denyGeneration = 0;

  function deny(): ObservabilityConsentSetResult {
    denyGeneration++;
    applyConsent(false);
    return consentResult(trySave("denied"));
  }

  async function grant(): Promise<ObservabilityConsentSetResult> {
    // Dismissing a repeat confirmation would otherwise turn sharing off.
    if (consentGranted) return consentResult(true);
    const generation = denyGeneration;
    let confirmed = false;
    try {
      confirmed = await confirmGrant();
    } catch (err) {
      log.warn("[observability] grant confirmation failed", err);
    }
    // Torn down while the dialog was open: the database may already be closed.
    if (!ipc) return { state: { needsPrompt: true }, saved: false };
    if (generation !== denyGeneration) {
      return { ...consentResult(false), declined: true };
    }
    if (!confirmed) {
      applyConsent(false);
      const saved = trySave("denied");
      return { ...consentResult(saved), declined: true };
    }
    // Sharing is only turned on once the choice is stored.
    if (!trySave("granted")) return consentResult(false);
    applyConsent(true);
    return consentResult(true);
  }

  function shutdownIPC(): void {
    if (!ipc) return;
    try {
      shutdownObservabilityRecordIPC();
      for (const channel of HANDLED_CHANNELS) ipc.removeHandler(channel);
    } catch (err) {
      log.warn("[observability] IPC teardown failed", err);
    }
    ipc = undefined;
  }

  return {
    timeline,
    handles,

    onRepositoryLoaded(root: string): void {
      try {
        ctx.setLoadedRoot(root);
        void viewScopeOf(root)
          .then((scope) => ctx.setViewScope(root, scope))
          .catch(() => {});
        // Not awaited: a load must never wait on sharedStoreList.
        void shared.refresh(root, randomUUID());
      } catch (err) {
        log.warn("[observability] repository load bookkeeping failed", err);
      }
    },

    onRepositoryUnloaded(root: string): void {
      try {
        handles.clearRepository(root);
        ctx.setLoadedRoot(undefined);
      } catch (err) {
        log.warn("[observability] repository unload bookkeeping failed", err);
      }
    },

    initIPC(ipcMain: Electron.IpcMain): void {
      try {
        const state = loadConsentState();
        consentGranted = state.choice === "granted" && !state.needsPrompt;
      } catch (err) {
        log.warn("[observability] could not read the consent choice", err);
      }
      observability.setConsent(consentGranted);

      initObservabilityRecordIPC(ipcMain, {
        onCommandHandled: (commandId, handledAt) =>
          timeline.handled(commandId, handledAt),
        onRepositoryContext: (fields) => ctx.update(fields),
      });
      ipcMain.handle(ipcEvent.OBSERVABILITY_CAPABILITIES, () => ({
        remote: observability.capabilities.remote,
      }));
      ipcMain.handle(ipcEvent.OBSERVABILITY_CONSENT_GET, () =>
        loadConsentState()
      );
      ipcMain.handle(
        ipcEvent.OBSERVABILITY_CONSENT_SET,
        (
          _event,
          raw: unknown
        ):
          | ObservabilityConsentSetResult
          | Promise<ObservabilityConsentSetResult> => {
          const choice = parseConsentChoice(raw);
          if (!choice) {
            log.warn("[observability] ignored an invalid consent choice");
            return consentResult(false);
          }
          // Without a remote provider there is nothing to consent to.
          if (!observability.capabilities.remote) return consentResult(false);
          // Denied never waits on a dialog; only a grant needs the user's confirmation.
          return choice === "granted" ? grant() : deny();
        }
      );
      ipc = ipcMain;
    },

    shutdownIPC,

    async shutdown(deadlineMs: number): Promise<void> {
      // Before the provider shuts down, so the flushed records reach it too.
      try {
        timeline.flush();
      } catch (err) {
        log.warn("[observability] timeline flush failed", err);
      }
      try {
        let timer: ReturnType<typeof setTimeout> | undefined;
        // The provider is told the deadline, but quit must not trust it to keep it.
        await Promise.race([
          observability.shutdown(deadlineMs),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, deadlineMs);
          }),
        ]);
        clearTimeout(timer);
      } catch (err) {
        log.warn("[observability] shutdown failed", err);
      }
      try {
        journal.close();
      } catch (err) {
        log.warn("[observability] journal close failed", err);
      }
      shutdownIPC();
    },
  };
}
