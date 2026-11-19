// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Lore emits no "lock acquired" event, only a wait WARN, so the banner's
// lifecycle is inferred: shown on the WARN, cleared on the first non-LOG event
// (past the lock), with LORE_INVOKE_END as the fallback. These pin that
// inference down, including the ordering case where the WARN and the first
// real event land in the same IPC flush.
//
// @vitest-environment jsdom

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { resetLoreEventDispatcher } from "@renderer/utils/loreEventDispatcher";
import { beforeEach, describe, expect, it, vi } from "vitest";

import alertBannersReducer from "../../slices/alertBannersSlice";
import {
  REPOSITORY_LOCKED_ALERT_ID,
  repositoryLockAlertMiddleware,
} from "../repositoryLockAlertMiddleware";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { IpcLoreEventBatch } from "@shared/invoke";

const lockWaitLog = (): LoreEvent =>
  ({
    tag: LoreEventTag.LOG,
    data: {
      location: "lore_base::fs::lock",
      message: "Waiting for lock on repository",
    },
  }) as unknown as LoreEvent;

const otherLog = (): LoreEvent =>
  ({
    tag: LoreEventTag.LOG,
    data: { location: "lore_transport::grpc", message: "connecting" },
  }) as unknown as LoreEvent;

const progress = (): LoreEvent =>
  ({ tag: LoreEventTag.PROGRESS, data: {} }) as unknown as LoreEvent;

describe("repositoryLockAlertMiddleware", () => {
  let deliver: (batch: IpcLoreEventBatch) => void;
  let endInvoke: (commandId: string) => void;

  beforeEach(() => {
    resetLoreEventDispatcher();
    window.api = {
      onLoreEvent: vi.fn((cb) => {
        deliver = (batch) => cb({} as never, batch);
        return vi.fn();
      }),
      onLoreInvokeEnd: vi.fn((cb) => {
        endInvoke = (commandId) => cb({} as never, { commandId });
        return vi.fn();
      }),
    } as unknown as typeof window.api;
  });

  const makeStore = () =>
    configureStore({
      reducer: { alertBanners: alertBannersReducer },
      middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware({ serializableCheck: false }).concat(
          repositoryLockAlertMiddleware
        ),
    });

  const alertIds = (store: ReturnType<typeof makeStore>) =>
    store.getState().alertBanners.alerts.map((alert) => alert.id);

  it("shows the banner on a lock-wait warning", () => {
    const store = makeStore();

    deliver({ commandId: "cmd-1", events: [lockWaitLog()] });

    expect(alertIds(store)).toEqual([REPOSITORY_LOCKED_ALERT_ID]);
  });

  it("clears the banner on the first non-LOG event, before the command ends", () => {
    const store = makeStore();

    deliver({ commandId: "cmd-1", events: [lockWaitLog()] });
    deliver({ commandId: "cmd-1", events: [progress()] });

    expect(alertIds(store)).toEqual([]);
  });

  it("keeps the banner while only LOG events arrive", () => {
    const store = makeStore();

    deliver({ commandId: "cmd-1", events: [lockWaitLog()] });
    deliver({ commandId: "cmd-1", events: [otherLog()] });

    expect(alertIds(store)).toEqual([REPOSITORY_LOCKED_ALERT_ID]);
  });

  it("ignores events from other commands when deciding to clear", () => {
    const store = makeStore();

    deliver({ commandId: "cmd-1", events: [lockWaitLog()] });
    deliver({ commandId: "cmd-2", events: [progress()] });

    expect(alertIds(store)).toEqual([REPOSITORY_LOCKED_ALERT_ID]);
  });

  it("never shows the banner when the lock was acquired within the same flush", () => {
    const store = makeStore();

    deliver({ commandId: "cmd-1", events: [lockWaitLog(), progress()] });

    expect(alertIds(store)).toEqual([]);
  });

  it("shows the banner when a second wait follows progress in the same flush", () => {
    const store = makeStore();

    deliver({
      commandId: "cmd-1",
      events: [lockWaitLog(), progress(), lockWaitLog()],
    });

    expect(alertIds(store)).toEqual([REPOSITORY_LOCKED_ALERT_ID]);
  });

  it("keeps the banner until every waiting command has proceeded", () => {
    const store = makeStore();

    deliver({ commandId: "cmd-1", events: [lockWaitLog()] });
    deliver({ commandId: "cmd-2", events: [lockWaitLog()] });
    deliver({ commandId: "cmd-1", events: [progress()] });
    expect(alertIds(store)).toEqual([REPOSITORY_LOCKED_ALERT_ID]);

    deliver({ commandId: "cmd-2", events: [progress()] });
    expect(alertIds(store)).toEqual([]);
  });

  it("clears the banner on invoke end for commands that stay silent", () => {
    const store = makeStore();

    deliver({ commandId: "cmd-1", events: [lockWaitLog()] });
    endInvoke("cmd-1");

    expect(alertIds(store)).toEqual([]);
  });

  it("re-shows the banner when the same command waits on the lock again", () => {
    const store = makeStore();

    deliver({ commandId: "cmd-1", events: [lockWaitLog()] });
    deliver({ commandId: "cmd-1", events: [progress()] });
    expect(alertIds(store)).toEqual([]);

    deliver({ commandId: "cmd-1", events: [lockWaitLog()] });
    expect(alertIds(store)).toEqual([REPOSITORY_LOCKED_ALERT_ID]);
  });
});
