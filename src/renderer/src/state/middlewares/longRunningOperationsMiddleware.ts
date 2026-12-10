// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { subscribeGlobalBatch } from "@renderer/utils/loreEventDispatcher";
import {
  isProgressRowCommand,
  releaseProgressRowCommand,
} from "@renderer/utils/loreProgressRowCommands";
import {
  IN_FLIGHT_REVEAL_MS,
  parseInFlightSummary,
} from "@shared/inFlightCommands";
import {
  classifyLockWait,
  isRepositoryLockWaitLog,
  lockWaitedSeconds,
} from "@shared/loreLogRelevance";

import {
  addLongRunningOperation,
  COUNTED_LORE_CALLS,
  removeLongRunningOperation,
  setLongRunningOperationCounts,
  removeInFlightCommand,
  setInFlightCommands,
  setLongRunningOperationLockWait,
} from "../slices/longRunningOperationsSlice";

import type { ILockWait } from "../slices/longRunningOperationsSlice";
import type { AppDispatch, RootState } from "../store";
import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { Middleware, MiddlewareAPI } from "@reduxjs/toolkit";

export const LONG_RUNNING_THRESHOLD_MS = IN_FLIGHT_REVEAL_MS;
export const COUNT_FLUSH_INTERVAL_MS = 250;

const COUNTED_EVENT_TAGS: Record<string, LoreEventTag> = {
  revisionHistory: LoreEventTag.REVISION_HISTORY_ENTRY,
  branchList: LoreEventTag.BRANCH_LIST_ENTRY,
};

interface ITrackedCommand {
  loreCall: string;
  repositoryPath: string;
  startedAt: number;
  count?: number;
  lockWait?: ILockWait;
  published: boolean;
  revealTimer?: ReturnType<typeof setTimeout>;
  // Read once at LORE_INVOKE and kept: a cancelled read's call runs on until
  // LORE_INVOKE_END and must not surface as a new row.
  hasProgressRow: boolean;
}

// Same inference as repositoryLockAlertMiddleware: Lore emits no "lock
// acquired" event, and main forwards only relevant LOGs, so any non-LOG event
// means the command is past the lock.
const isPastLockEvent = (event: LoreEvent) =>
  event?.tag !== undefined && event.tag !== LoreEventTag.LOG;

const logMessage = (event: LoreEvent | undefined) =>
  event?.tag === LoreEventTag.LOG ? event.data?.message : undefined;

// Every Lore call is tracked in memory, but only reaches the store once it is
// worth a toast row: a counted read past the threshold, or any call stuck on a
// lock. Publishing every call would cost two dispatches per invoke.
export const longRunningOperationsMiddleware: Middleware =
  (storeApi: MiddlewareAPI<AppDispatch, RootState>) => (next) => {
    // Keyed by commandId (runtime-controlled ulid).
    const tracked: Record<string, ITrackedCommand> = Object.create(null);
    let dirtyCounts: Record<string, true> = Object.create(null);
    let flushTimer: ReturnType<typeof setTimeout> | undefined;

    const publish = (commandId: string, command: ITrackedCommand) => {
      clearTimeout(command.revealTimer);
      command.revealTimer = undefined;
      command.published = true;
      storeApi.dispatch(
        addLongRunningOperation({
          commandId,
          operation: {
            loreCall: command.loreCall,
            repositoryPath: command.repositoryPath,
            startedAt: command.startedAt,
            ...(command.count !== undefined ? { count: command.count } : {}),
            ...(command.lockWait ? { lockWait: { ...command.lockWait } } : {}),
            ...(command.hasProgressRow ? { hasProgressRow: true } : {}),
          },
        })
      );
    };

    const unpublish = (commandId: string, command: ITrackedCommand) => {
      command.published = false;
      storeApi.dispatch(removeLongRunningOperation(commandId));
    };

    const flushCounts = () => {
      flushTimer = undefined;
      const counts: Record<string, number> = Object.create(null);
      for (const commandId of Object.keys(dirtyCounts)) {
        const command = tracked[commandId];
        if (command?.published && command.count !== undefined) {
          counts[commandId] = command.count;
        }
      }
      dirtyCounts = Object.create(null);
      if (Object.keys(counts).length > 0) {
        storeApi.dispatch(setLongRunningOperationCounts(counts));
      }
    };

    // Trailing throttle: at most one count dispatch per interval, whatever
    // the stream rate.
    const markCountDirty = (commandId: string) => {
      dirtyCounts[commandId] = true;
      flushTimer ??= setTimeout(flushCounts, COUNT_FLUSH_INTERVAL_MS);
    };

    const startLockWait = (
      commandId: string,
      command: ITrackedCommand,
      message: string | undefined
    ) => {
      command.lockWait = {
        kind: classifyLockWait(message, command.repositoryPath),
        since: Date.now() - lockWaitedSeconds(message) * 1000,
      };
      if (command.published) {
        storeApi.dispatch(
          setLongRunningOperationLockWait({
            commandId,
            lockWait: { ...command.lockWait },
          })
        );
      } else {
        publish(commandId, command);
      }
    };

    const endLockWait = (commandId: string, command: ITrackedCommand) => {
      command.lockWait = undefined;
      if (!command.published) return;
      if (COUNTED_LORE_CALLS.has(command.loreCall)) {
        storeApi.dispatch(setLongRunningOperationLockWait({ commandId }));
      } else {
        // Only the lock made this call row-worthy.
        unpublish(commandId, command);
      }
    };

    window.api.onLoreInFlight((_ipcEvent, summary) => {
      storeApi.dispatch(
        setInFlightCommands(parseInFlightSummary(summary).commands)
      );
    });

    window.api.onLoreInvoke((_ipcEvent, args) => {
      const commandId = args?.commandId;
      const loreLibCall = args?.loreLibCall;
      if (typeof commandId !== "string" || typeof loreLibCall !== "string") {
        return;
      }
      const command: ITrackedCommand = {
        loreCall: loreLibCall,
        repositoryPath:
          typeof args?.repositoryPath === "string" ? args.repositoryPath : "",
        startedAt: Date.now(),
        published: false,
        hasProgressRow: isProgressRowCommand(commandId),
      };
      tracked[commandId] = command;
      // A row-owning read's own row already carries its elapsed time.
      if (COUNTED_LORE_CALLS.has(loreLibCall) && !command.hasProgressRow) {
        command.revealTimer = setTimeout(
          () => publish(commandId, command),
          LONG_RUNNING_THRESHOLD_MS
        );
      }
    });

    // Main sends this from a finally, so it covers success, failure and cancel.
    window.api.onLoreInvokeEnd((_ipcEvent, args) => {
      const commandId = args?.commandId;
      if (typeof commandId !== "string") return;
      releaseProgressRowCommand(commandId);
      // Main's summary can lag an end by up to a second; drop the row now so
      // its Cancel never targets a finished command.
      if (
        storeApi
          .getState()
          .longRunningOperations?.inFlight?.some(
            (inFlight) => inFlight.commandId === commandId
          )
      ) {
        storeApi.dispatch(removeInFlightCommand(commandId));
      }
      const command = tracked[commandId];
      if (!command) return;
      clearTimeout(command.revealTimer);
      delete tracked[commandId];
      delete dirtyCounts[commandId];
      if (command.published) {
        storeApi.dispatch(removeLongRunningOperation(commandId));
      }
    });

    subscribeGlobalBatch((events, { commandId }) => {
      const command = tracked[commandId];
      if (!command) return;

      const countedTag = Object.hasOwn(COUNTED_EVENT_TAGS, command.loreCall)
        ? COUNTED_EVENT_TAGS[command.loreCall]
        : undefined;
      if (countedTag !== undefined) {
        let streamed = 0;
        for (const event of events) {
          if (event?.tag === countedTag) streamed++;
        }
        if (streamed > 0) {
          command.count = (command.count ?? 0) + streamed;
          if (command.published) markCountDirty(commandId);
        }
      }

      const lastWarnIndex = events.findLastIndex(isRepositoryLockWaitLog);
      const lastPastIndex = events.findLastIndex(isPastLockEvent);
      if (lastWarnIndex > lastPastIndex) {
        if (!command.lockWait) {
          startLockWait(commandId, command, logMessage(events[lastWarnIndex]));
        }
      } else if (lastPastIndex !== -1 && command.lockWait) {
        endLockWait(commandId, command);
      }
    });

    return (action) => next(action);
  };
