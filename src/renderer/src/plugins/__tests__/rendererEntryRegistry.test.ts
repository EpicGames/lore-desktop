// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { definePluginRenderer } from "@lore-vcs/desktop-plugins-sdk/renderer";
import { afterEach, describe, expect, it } from "vitest";

import {
  __resetRendererEntryRegistryForTests,
  getEntry,
  getLastSeenEpoch,
  isActivated,
  markActivated,
  removeEntry,
  setLastSeenEpoch,
  setPendingActivation,
  storeEntry,
  takePendingActivation,
} from "../rendererEntryRegistry";

import type { PluginBridge } from "@lore-vcs/desktop-plugins-sdk";
import type { PluginRendererEntry } from "@lore-vcs/desktop-plugins-sdk/renderer";

function makeEntry(): PluginRendererEntry<never> {
  return definePluginRenderer<never>(() => ({
    register: () => undefined,
  }));
}

function pend(pluginId: string, epoch: number): void {
  setPendingActivation(
    pluginId,
    epoch,
    {} as PluginBridge,
    "1.0.0",
    "user",
    "unsigned"
  );
}

describe("rendererEntryRegistry — removeEntry", () => {
  afterEach(() => {
    __resetRendererEntryRegistryForTests();
  });

  it("drops the stored entry", () => {
    const entry = makeEntry();
    storeEntry("@test/a", entry);
    expect(getEntry("@test/a")).toBe(entry);

    removeEntry("@test/a");
    expect(getEntry("@test/a")).toBeNull();
  });

  it("drops the activation flag with the entry", () => {
    storeEntry("@test/a", makeEntry());
    markActivated("@test/a");
    expect(isActivated("@test/a")).toBe(true);

    removeEntry("@test/a");
    expect(isActivated("@test/a")).toBe(false);
  });

  it("leaves other plugins' entries intact", () => {
    const entryB = makeEntry();
    storeEntry("@test/a", makeEntry());
    storeEntry("@test/b", entryB);

    removeEntry("@test/a");
    expect(getEntry("@test/a")).toBeNull();
    expect(getEntry("@test/b")).toBe(entryB);
  });

  it("does not throw for an unknown plugin id", () => {
    expect(() => removeEntry("@test/never-stored")).not.toThrow();
    expect(getEntry("@test/never-stored")).toBeNull();
  });

  it("keeps lastSeenEpoch so epoch gating survives a reload", () => {
    storeEntry("@test/a", makeEntry());
    setLastSeenEpoch("@test/a", 4);

    removeEntry("@test/a");
    expect(getLastSeenEpoch("@test/a")).toBe(4);
  });

  it("keeps a pending activation so the next load can replay it", () => {
    // Main activates the reloaded plugin's new instance before telling the
    // renderer to reload, so the pending activation belongs to the load that
    // follows removeEntry, not the one it tears down.
    storeEntry("@test/a", makeEntry());
    pend("@test/a", 9);

    removeEntry("@test/a");
    const pending = takePendingActivation("@test/a");
    expect(pending?.epoch).toBe(9);
  });

  it("treats a prototype-name plugin id as an ordinary key", () => {
    const entry = makeEntry();
    storeEntry("__proto__", entry);
    expect(getEntry("__proto__")).toBe(entry);

    removeEntry("__proto__");
    expect(getEntry("__proto__")).toBeNull();
  });
});
