// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import i18nInstance from "@renderer/utils/i18n";
import { subscribeGlobalBatch } from "@renderer/utils/loreEventDispatcher";
import { isRepositoryLockWaitLog } from "@shared/loreLogRelevance";

import { addAlertBanner, removeAlertBanner } from "../slices/alertBannersSlice";

import type { AppDispatch, RootState } from "../store";
import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { Middleware, MiddlewareAPI } from "@reduxjs/toolkit";

export const REPOSITORY_LOCKED_ALERT_ID = "repository-locked";

// Lore emits no "lock acquired" event, only the wait WARN. Main filters the
// LOG stream (see loreLogRelevance), so any non-LOG event reaching the
// renderer means the command is past the lock and doing real work.
const isPastLockEvent = (event: LoreEvent) => event.tag !== LoreEventTag.LOG;

// Lore waits on a held repository lock with no timeout, so without this the
// app just looks frozen while the CLI shows a warning.
export const repositoryLockAlertMiddleware: Middleware =
  (storeApi: MiddlewareAPI<AppDispatch, RootState>) => (next) => {
    // Keyed by commandId (runtime-controlled ulid).
    const waitingCommands: Record<string, true> = Object.create(null);

    const stopWaiting = (commandId: string) => {
      delete waitingCommands[commandId];
      if (Object.keys(waitingCommands).length === 0) {
        storeApi.dispatch(removeAlertBanner(REPOSITORY_LOCKED_ALERT_ID));
      }
    };

    subscribeGlobalBatch((events, { commandId }) => {
      if (waitingCommands[commandId]) {
        if (events.some(isPastLockEvent)) {
          stopWaiting(commandId);
        }
        return;
      }

      const lastWarnIndex = events.findLastIndex(isRepositoryLockWaitLog);
      if (lastWarnIndex === -1) return;
      // The lock was already acquired within this flush; don't flash the banner.
      if (events.slice(lastWarnIndex + 1).some(isPastLockEvent)) return;

      waitingCommands[commandId] = true;
      storeApi.dispatch(
        addAlertBanner({
          id: REPOSITORY_LOCKED_ALERT_ID,
          status: "warning",
          message: i18nInstance.t("repositoryLock.banner.waiting"),
        })
      );
    });

    // Fallback for commands that finish without emitting a non-LOG event.
    window.api.onLoreInvokeEnd((_ipcEvent, { commandId }) => {
      if (!waitingCommands[commandId]) return;
      stopWaiting(commandId);
    });

    return (action) => next(action);
  };
