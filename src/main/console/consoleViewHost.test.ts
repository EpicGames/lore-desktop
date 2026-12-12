// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import {
  createConsoleViewHost,
  ensureConsoleViewIfExpanded,
} from "./consoleViewHost";

function setup() {
  const send = vi.fn();
  const createTarget = vi.fn(() => ({
    id: 7,
    isDestroyed: () => false,
    send,
  }));
  return {
    send,
    createTarget,
    host: createConsoleViewHost(createTarget),
  };
}

describe("consoleViewHost", () => {
  it("creates no view until ensure is called", () => {
    const { host, createTarget } = setup();
    ensureConsoleViewIfExpanded(host, false);
    expect(createTarget).not.toHaveBeenCalled();
  });

  it("drops messages while collapsed without creating a view", () => {
    const { host, createTarget, send } = setup();
    ensureConsoleViewIfExpanded(host, false);
    host.target.send("a", 1);
    host.send("b", 2);
    expect(createTarget).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("creates the view at startup when persisted expanded", () => {
    const { host, createTarget } = setup();
    ensureConsoleViewIfExpanded(host, true);
    expect(createTarget).toHaveBeenCalledTimes(1);
  });

  it("creates the view once on repeated expands", () => {
    const { host, createTarget } = setup();
    host.ensure();
    host.ensure();
    expect(createTarget).toHaveBeenCalledTimes(1);
  });

  it("drops messages sent before ready and delivers replay then live messages once ready", () => {
    const { host, send } = setup();
    host.ensure();
    for (let i = 0; i < 600; i++) {
      host.target.send("lore:event", i);
    }
    expect(send).not.toHaveBeenCalled();

    host.markReady(() => {
      host.send("console:replay-in-progress", ["cmd-1"]);
    });
    host.send("lore:event", "live");

    expect(send.mock.calls).toEqual([
      ["console:replay-in-progress", ["cmd-1"]],
      ["lore:event", "live"],
    ]);
  });

  it("runs onReady only once per readiness transition", () => {
    const { host } = setup();
    const onReady = vi.fn();
    host.markReady(onReady);
    expect(onReady).not.toHaveBeenCalled();

    host.ensure();
    host.markReady(onReady);
    host.markReady(onReady);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("drops messages after reset until recreated and ready", () => {
    const { host, send, createTarget } = setup();
    host.ensure();
    host.markReady();
    host.reset();
    host.send("dropped");
    host.ensure();
    host.markReady();
    expect(createTarget).toHaveBeenCalledTimes(2);
    expect(send).not.toHaveBeenCalled();
  });

  it("reports the real id once created and -1 before", () => {
    const { host } = setup();
    expect(host.target.id).toBe(-1);
    host.ensure();
    expect(host.target.id).toBe(7);
  });

  it("drops messages during navigation and replays when ready again", () => {
    const { host, send } = setup();
    host.ensure();
    host.markReady();
    host.markNotReady();
    host.send("dropped");
    expect(send).not.toHaveBeenCalled();

    host.markReady(() => {
      host.send("console:replay-in-progress", ["cmd-2"]);
    });
    host.send("live");
    expect(send.mock.calls).toEqual([
      ["console:replay-in-progress", ["cmd-2"]],
      ["live"],
    ]);
  });
});
