// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for the contribution registry's subscription and notification
// semantics. Verifies the per-tag subscriber list, coalesced notifications,
// deterministic ordering, and refcounted teardown.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  __resetContributionRegistryForTests,
  createContributionRegistry,
} from "../contributionRegistry";

import type { ContributionRegistry } from "../contributionRegistry";

let registry: ContributionRegistry;

beforeEach(() => {
  registry = createContributionRegistry();
});

afterEach(() => {
  __resetContributionRegistryForTests();
});

// Flush microtask-coalesced notifications.
async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

// ---------------------------------------------------------------------------
// Subscription semantics
// ---------------------------------------------------------------------------

describe("contributionRegistry — subscription semantics", () => {
  it("subscribe returns a disposable that removes the listener", async () => {
    const listener = vi.fn();
    const sub = registry.subscribe("toolbar.main", listener);

    registry.provide("toolbar.main", {
      pluginId: "@test/a",
      component: () => null,
      mode: "append",
    });

    await flushMicrotasks();
    expect(listener).toHaveBeenCalledTimes(1);

    sub.dispose();
    listener.mockClear();

    registry.provide("toolbar.main", {
      pluginId: "@test/b",
      component: () => null,
      mode: "append",
    });

    await flushMicrotasks();
    expect(listener).not.toHaveBeenCalled();
  });

  it("multiple subscribers for the same tag all receive notifications", async () => {
    const listener1 = vi.fn();
    const listener2 = vi.fn();
    const listener3 = vi.fn();

    registry.subscribe("toolbar.main", listener1);
    registry.subscribe("toolbar.main", listener2);
    registry.subscribe("toolbar.main", listener3);

    registry.provide("toolbar.main", {
      pluginId: "@test/a",
      component: () => null,
      mode: "append",
    });

    await flushMicrotasks();

    expect(listener1).toHaveBeenCalledTimes(1);
    expect(listener2).toHaveBeenCalledTimes(1);
    expect(listener3).toHaveBeenCalledTimes(1);
  });

  it("notifications are coalesced: N provide() calls in one tick produce one notification", async () => {
    const listener = vi.fn();
    registry.subscribe("toolbar.main", listener);

    // Three provide() calls synchronously.
    registry.provide("toolbar.main", {
      pluginId: "@test/a",
      component: () => null,
      mode: "append",
    });
    registry.provide("toolbar.main", {
      pluginId: "@test/b",
      component: () => null,
      mode: "append",
    });
    registry.provide("toolbar.main", {
      pluginId: "@test/c",
      component: () => null,
      mode: "append",
    });

    await flushMicrotasks();

    // Only one notification despite three mutations.
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("subscribers for different tags are independent", async () => {
    const listenerA = vi.fn();
    const listenerB = vi.fn();

    registry.subscribe("toolbar.main", listenerA);
    registry.subscribe("toolbar.right", listenerB);

    registry.provide("toolbar.main", {
      pluginId: "@test/a",
      component: () => null,
      mode: "append",
    });

    await flushMicrotasks();

    expect(listenerA).toHaveBeenCalledTimes(1);
    expect(listenerB).not.toHaveBeenCalled();
  });

  it("disposing all subscribers for a tag cleans up the listener list", async () => {
    const listener1 = vi.fn();
    const listener2 = vi.fn();

    const sub1 = registry.subscribe("toolbar.main", listener1);
    const sub2 = registry.subscribe("toolbar.main", listener2);

    sub1.dispose();
    sub2.dispose();

    registry.provide("toolbar.main", {
      pluginId: "@test/a",
      component: () => null,
      mode: "append",
    });

    await flushMicrotasks();

    // No listeners remain — no notifications.
    expect(listener1).not.toHaveBeenCalled();
    expect(listener2).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Deterministic ordering
// ---------------------------------------------------------------------------

describe("contributionRegistry — deterministic ordering", () => {
  it("entries are sorted by order ascending, then pluginId lexicographic", () => {
    registry.provide("toolbar.main", {
      pluginId: "@test/z",
      component: "Z",
      mode: "append",
      order: 1,
    });
    registry.provide("toolbar.main", {
      pluginId: "@test/a",
      component: "A",
      mode: "append",
      order: 0,
    });
    registry.provide("toolbar.main", {
      pluginId: "@test/m",
      component: "M",
      mode: "append",
      order: 1,
    });

    const entries = registry.get("toolbar.main");
    const ids = entries.map((e) => e.pluginId);
    // order 0 first (@test/a), then order 1 sorted by pluginId (@test/m < @test/z).
    expect(ids).toEqual(["@test/a", "@test/m", "@test/z"]);
  });

  it("get() returns a frozen array", () => {
    registry.provide("toolbar.main", {
      pluginId: "@test/a",
      component: "A",
      mode: "append",
    });

    const entries = registry.get("toolbar.main");
    expect(Object.isFrozen(entries)).toBe(true);
  });

  it("get() returns the EMPTY sentinel for tags with no contributions", () => {
    const a = registry.get("nonexistent.tag");
    const b = registry.get("another.nonexistent");
    // Same reference — the shared empty sentinel.
    expect(a).toBe(b);
    expect(a.length).toBe(0);
  });

  it("get() returns referentially stable snapshot until mutation", () => {
    registry.provide("toolbar.main", {
      pluginId: "@test/a",
      component: "A",
      mode: "append",
    });

    const snap1 = registry.get("toolbar.main");
    const snap2 = registry.get("toolbar.main");
    expect(snap1).toBe(snap2);

    // After mutation, new snapshot.
    registry.provide("toolbar.main", {
      pluginId: "@test/b",
      component: "B",
      mode: "append",
    });

    const snap3 = registry.get("toolbar.main");
    expect(snap3).not.toBe(snap1);
  });
});

// ---------------------------------------------------------------------------
// disposePlugin
// ---------------------------------------------------------------------------

describe("contributionRegistry — disposePlugin", () => {
  it("removes all contributions for a plugin across all tags", async () => {
    const listener = vi.fn();
    registry.subscribe("toolbar.main", listener);

    registry.provide("toolbar.main", {
      pluginId: "@test/target",
      component: "T",
      mode: "append",
    });
    registry.provide("toolbar.right", {
      pluginId: "@test/target",
      component: "T2",
      mode: "append",
    });
    registry.provide("toolbar.main", {
      pluginId: "@test/other",
      component: "O",
      mode: "append",
    });

    await flushMicrotasks();
    listener.mockClear();

    registry.disposePlugin("@test/target");

    await flushMicrotasks();

    // Only @test/other remains on toolbar.main.
    const entries = registry.get("toolbar.main");
    expect(entries.length).toBe(1);
    expect(entries[0].pluginId).toBe("@test/other");

    // toolbar.right is now empty.
    expect(registry.get("toolbar.right").length).toBe(0);

    // Listener was notified.
    expect(listener).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// provide() dispose
// ---------------------------------------------------------------------------

describe("contributionRegistry — provide dispose", () => {
  it("dispose removes the specific contribution entry", async () => {
    const disposable = registry.provide("toolbar.main", {
      pluginId: "@test/a",
      component: "A",
      mode: "append",
    });

    registry.provide("toolbar.main", {
      pluginId: "@test/b",
      component: "B",
      mode: "append",
    });

    expect(registry.get("toolbar.main").length).toBe(2);

    disposable.dispose();

    // Only @test/b remains.
    const entries = registry.get("toolbar.main");
    expect(entries.length).toBe(1);
    expect(entries[0].pluginId).toBe("@test/b");
  });

  it("double dispose is idempotent", () => {
    const disposable = registry.provide("toolbar.main", {
      pluginId: "@test/a",
      component: "A",
      mode: "append",
    });

    disposable.dispose();
    disposable.dispose();

    expect(registry.get("toolbar.main").length).toBe(0);
  });
});
