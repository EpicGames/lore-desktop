// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import type { PluginPort, PortMessage } from "../port";

// Type-only sentinel: PluginPort and the PortMessage wire envelope are used
// by the renderer bridge, so their signatures must stay stable.
describe("PluginPort interface + PortMessage envelope", () => {
  it("PluginPort has postMessage / onMessage / dispose", () => {
    const stub: PluginPort = {
      postMessage: () => {},
      onMessage: () => ({ dispose: () => {} }),
      dispose: () => {},
    };
    expect(typeof stub.postMessage).toBe("function");
    expect(typeof stub.onMessage).toBe("function");
    expect(typeof stub.dispose).toBe("function");
  });

  it("onMessage returns a Disposable", () => {
    const stub: PluginPort = {
      postMessage: () => {},
      onMessage: () => ({ dispose: () => {} }),
      dispose: () => {},
    };
    const sub = stub.onMessage(() => {});
    expect(typeof sub.dispose).toBe("function");
  });

  it("PortMessage carries channel, payloads, pluginId", () => {
    const msg: PortMessage = {
      channel: "lore.event",
      payloads: [{ tag: 1 }, { tag: 2 }],
      pluginId: "@urc/hello",
    };
    expect(msg.channel).toBe("lore.event");
    expect(msg.payloads.length).toBe(2);
    expect(msg.pluginId).toBe("@urc/hello");
  });
});
