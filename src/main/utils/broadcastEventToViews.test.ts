// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ipcEvent } from "@shared/ipcEvents";

import { broadCastEventToViews } from "./broadcastEventToViews";

import type { WebContents } from "electron";

function mockWebContents(destroyed = false): WebContents {
  return {
    isDestroyed: () => destroyed,
    send: vi.fn(),
  } as unknown as WebContents;
}

describe("broadCastEventToViews", () => {
  it("sends event to all views", () => {
    const view1 = mockWebContents();
    const view2 = mockWebContents();
    const broadcast = broadCastEventToViews(() => [view1, view2]);

    broadcast(ipcEvent.LORE_INVOKE, { data: "test" });

    expect(view1.send).toHaveBeenCalledWith(ipcEvent.LORE_INVOKE, {
      data: "test",
    });
    expect(view2.send).toHaveBeenCalledWith(ipcEvent.LORE_INVOKE, {
      data: "test",
    });
  });

  it("skips destroyed views", () => {
    const alive = mockWebContents(false);
    const destroyed = mockWebContents(true);
    const broadcast = broadCastEventToViews(() => [alive, destroyed]);

    broadcast(ipcEvent.LORE_INVOKE, { commandId: "abc" });

    expect(alive.send).toHaveBeenCalledOnce();
    expect(destroyed.send).not.toHaveBeenCalled();
  });

  it("handles empty views array", () => {
    const broadcast = broadCastEventToViews(() => []);

    expect(() => broadcast(ipcEvent.LORE_INVOKE_END, {})).not.toThrow();
  });

  it("re-evaluates views getter on each call", () => {
    const view1 = mockWebContents();
    const view2 = mockWebContents();
    let views = [view1];
    const broadcast = broadCastEventToViews(() => views);

    broadcast(ipcEvent.LORE_INVOKE, {});
    expect(view1.send).toHaveBeenCalledOnce();
    expect(view2.send).not.toHaveBeenCalled();

    views = [view1, view2];
    broadcast(ipcEvent.LORE_INVOKE, {});
    expect(view1.send).toHaveBeenCalledTimes(2);
    expect(view2.send).toHaveBeenCalledOnce();
  });
});
