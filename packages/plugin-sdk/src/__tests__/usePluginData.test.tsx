// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  PluginBridgeContext,
  PluginDataStoreContext,
  PluginIdContext,
  type PluginDataStore,
} from "../react/_internal";
import { createPluginDataHook } from "../react/usePluginData";

import type { PluginBridge } from "../bridge";
import type { PluginContract } from "../pluginContract";

// --- Test contract -------------------------------------------------------

interface TestContract extends PluginContract {
  main: {
    data: {
      counter: number;
    };
  };
  renderer: {
    data: {
      theme: string;
    };
  };
}

const usePluginData = createPluginDataHook<TestContract>();

// --- Mock helpers --------------------------------------------------------

// Referentially stable snapshot objects, matching the registry's behaviour.
const NOT_EXPOSED: Readonly<{ exposed: false; value: undefined }> =
  Object.freeze({ exposed: false, value: undefined });

interface MockStoreEntry {
  exposed: boolean;
  value: unknown;
  // Cached result object — replaced only on value change (mirrors registry).
  cachedResult: { exposed: boolean; value: unknown };
  subscribers: Array<() => void>;
}

function createMockStore(): PluginDataStore & {
  entries: Record<string, MockStoreEntry>;
  expose(pluginId: string, key: string, initial: unknown): void;
  setValue(pluginId: string, key: string, value: unknown): void;
  subscriberCount(pluginId: string, key: string): number;
} {
  const entries: Record<string, MockStoreEntry> = Object.create(null);

  function ck(pluginId: string, key: string): string {
    return `${pluginId}\0${key}`;
  }

  const store: PluginDataStore & {
    entries: Record<string, MockStoreEntry>;
    expose(pluginId: string, key: string, initial: unknown): void;
    setValue(pluginId: string, key: string, value: unknown): void;
    subscriberCount(pluginId: string, key: string): number;
  } = {
    entries,

    get(pluginId: string, key: string) {
      const entry = entries[ck(pluginId, key)];
      if (!entry) return NOT_EXPOSED;
      return entry.cachedResult;
    },

    subscribe(
      pluginId: string,
      key: string,
      onStoreChange: () => void
    ): () => void {
      const k = ck(pluginId, key);
      let entry = entries[k];
      if (!entry) {
        // Park the subscriber — mirrors registry behaviour for
        // not-yet-exposed keys.
        entry = {
          exposed: false,
          value: undefined,
          cachedResult: NOT_EXPOSED as { exposed: boolean; value: unknown },
          subscribers: [],
        };
        entries[k] = entry;
      }
      entry.subscribers.push(onStoreChange);
      return () => {
        const idx = entry.subscribers.indexOf(onStoreChange);
        if (idx >= 0) entry.subscribers.splice(idx, 1);
      };
    },

    set(pluginId: string, key: string, value: unknown): void {
      const k = ck(pluginId, key);
      const entry = entries[k];
      if (!entry) return;
      entry.value = value;
      entry.cachedResult = { exposed: true, value };
      for (const cb of [...entry.subscribers]) cb();
    },

    expose(pluginId: string, key: string, initial: unknown): void {
      const k = ck(pluginId, key);
      const existing = entries[k];
      const subs = existing ? existing.subscribers : [];
      entries[k] = {
        exposed: true,
        value: initial,
        cachedResult: { exposed: true, value: initial },
        subscribers: subs,
      };
      // Notify parked subscribers.
      for (const cb of [...subs]) cb();
    },

    setValue(pluginId: string, key: string, value: unknown): void {
      store.set(pluginId, key, value);
    },

    subscriberCount(pluginId: string, key: string): number {
      const entry = entries[ck(pluginId, key)];
      return entry ? entry.subscribers.length : 0;
    },
  };

  return store;
}

function makeBridge(pluginId = "test.plugin"): PluginBridge {
  return {
    pluginId,
    log: vi.fn(),
    commands: {
      register: vi.fn(() => ({ dispose: vi.fn() })),
      execute: vi.fn(async () => null),
    },
    events: {
      on: vi.fn(() => ({ dispose: vi.fn() })),
    },
    contributions: {
      statusBar: {
        add: vi.fn(() => ({ dispose: vi.fn() })),
        update: vi.fn(),
        remove: vi.fn(),
      },
    },
    data: {
      get: vi.fn(async () => null),
      on: vi.fn(() => ({ dispose: vi.fn() })),
    },
    dispose: vi.fn(),
  } as unknown as PluginBridge;
}

function renderWithProviders(
  bridge: PluginBridge,
  store: PluginDataStore | null,
  ui: React.ReactElement
) {
  return render(
    <PluginIdContext.Provider value={bridge.pluginId}>
      <PluginBridgeContext.Provider value={bridge}>
        <PluginDataStoreContext.Provider value={store}>
          {ui}
        </PluginDataStoreContext.Provider>
      </PluginBridgeContext.Provider>
    </PluginIdContext.Provider>
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

// --- Tests ---------------------------------------------------------------

describe("usePluginData (via createPluginDataHook)", () => {
  it("reads an exposed own renderer key", () => {
    const bridge = makeBridge();
    const store = createMockStore();
    store.expose("test.plugin", "theme", "dark");

    const seen: unknown[] = [];
    function Probe() {
      const [value] = usePluginData("theme");
      seen.push(value);
      return <div>{String(value)}</div>;
    }

    renderWithProviders(bridge, store, <Probe />);

    expect(seen[seen.length - 1]).toBe("dark");
  });

  it("replays the current value on mount", () => {
    const bridge = makeBridge();
    const store = createMockStore();
    store.expose("test.plugin", "theme", "light");

    const seen: unknown[] = [];
    function Probe() {
      const [value] = usePluginData("theme");
      seen.push(value);
      return null;
    }

    renderWithProviders(bridge, store, <Probe />);

    // First render should see the current value.
    expect(seen).toContain("light");
  });

  it("re-renders on value update", () => {
    const bridge = makeBridge();
    const store = createMockStore();
    store.expose("test.plugin", "theme", "dark");

    const seen: unknown[] = [];
    function Probe() {
      const [value] = usePluginData("theme");
      seen.push(value);
      return <div>{String(value)}</div>;
    }

    renderWithProviders(bridge, store, <Probe />);

    act(() => {
      store.setValue("test.plugin", "theme", "light");
    });

    expect(seen[seen.length - 1]).toBe("light");
  });

  it("setter writes through for an own renderer key", () => {
    const bridge = makeBridge();
    const store = createMockStore();
    store.expose("test.plugin", "theme", "dark");

    const seen: unknown[] = [];
    let capturedSetter: ((v: string) => void) | null = null;

    function Probe() {
      const [value, setValue] = usePluginData("theme");
      seen.push(value);
      capturedSetter = setValue;
      return <div>{String(value)}</div>;
    }

    renderWithProviders(bridge, store, <Probe />);
    expect(seen[seen.length - 1]).toBe("dark");

    act(() => {
      capturedSetter!("light");
    });

    expect(seen[seen.length - 1]).toBe("light");
  });

  it("unsubscribes on unmount", () => {
    const bridge = makeBridge();
    const store = createMockStore();
    store.expose("test.plugin", "theme", "dark");

    function Probe() {
      usePluginData("theme");
      return null;
    }

    const { unmount } = renderWithProviders(bridge, store, <Probe />);

    expect(store.subscriberCount("test.plugin", "theme")).toBeGreaterThan(0);

    unmount();

    expect(store.subscriberCount("test.plugin", "theme")).toBe(0);
  });

  it("resubscribes when the key changes", () => {
    const bridge = makeBridge();
    const store = createMockStore();
    store.expose("test.plugin", "theme", "dark");
    store.expose("test.plugin", "counter", 42);

    // Use the untyped overload so we can change the key dynamically.
    const useUntypedData = createPluginDataHook();

    const seen: unknown[] = [];
    function Probe({ dataKey }: { dataKey: string }) {
      const [value] = useUntypedData(dataKey);
      seen.push(value);
      return null;
    }

    const { rerender } = renderWithProviders(
      bridge,
      store,
      <Probe dataKey="theme" />
    );

    expect(seen[seen.length - 1]).toBe("dark");
    // Old key should have a subscriber.
    expect(store.subscriberCount("test.plugin", "theme")).toBeGreaterThan(0);

    rerender(
      <PluginIdContext.Provider value={bridge.pluginId}>
        <PluginBridgeContext.Provider value={bridge}>
          <PluginDataStoreContext.Provider value={store}>
            <Probe dataKey="counter" />
          </PluginDataStoreContext.Provider>
        </PluginBridgeContext.Provider>
      </PluginIdContext.Provider>
    );

    expect(seen[seen.length - 1]).toBe(42);
    // Old key should be unsubscribed.
    expect(store.subscriberCount("test.plugin", "theme")).toBe(0);
    // New key should have a subscriber.
    expect(store.subscriberCount("test.plugin", "counter")).toBeGreaterThan(0);
  });

  it("renders without throwing for a not-yet-exposed key, then updates when exposed", () => {
    const bridge = makeBridge();
    const store = createMockStore();
    // Do NOT expose "theme" yet.

    const seen: unknown[] = [];
    function Probe() {
      const [value] = usePluginData("theme");
      seen.push(value);
      return <div>{value === undefined ? "none" : String(value)}</div>;
    }

    renderWithProviders(bridge, store, <Probe />);

    // Should render without throwing; value is undefined.
    expect(seen[seen.length - 1]).toBeUndefined();

    // Now expose the key.
    act(() => {
      store.expose("test.plugin", "theme", "dark");
    });

    expect(seen[seen.length - 1]).toBe("dark");
  });

  it("reads a foreign key (plugin:<id>/<key>)", () => {
    const bridge = makeBridge();
    const store = createMockStore();
    store.expose("other.plugin", "status", "online");

    const seen: unknown[] = [];
    // Use untyped overload for foreign keys.
    const useUntypedData = createPluginDataHook();

    function Probe() {
      const [value] = useUntypedData("plugin:other.plugin/status");
      seen.push(value);
      return null;
    }

    renderWithProviders(bridge, store, <Probe />);

    expect(seen[seen.length - 1]).toBe("online");
  });

  it("absent foreign key returns undefined without throwing", () => {
    // Tests the hook's behaviour when the store reports NOT_EXPOSED for a
    // key that was never exposed. Authorization gating is the host store
    // adapter's responsibility (tested in pluginDataStoreAdapter.test.ts),
    // not the hook's — the hook trusts the store's get() return value.
    const bridge = makeBridge();
    const store = createMockStore();
    // Do NOT expose the foreign key.

    const useUntypedData = createPluginDataHook();

    const seen: unknown[] = [];
    function Probe() {
      const [value] = useUntypedData("plugin:other.plugin/secret");
      seen.push(value);
      return null;
    }

    // Should not throw.
    renderWithProviders(bridge, store, <Probe />);

    expect(seen[seen.length - 1]).toBeUndefined();
  });

  it("denied foreign key (store returns NOT_EXPOSED) is indistinguishable from absent", () => {
    // Simulates the host store adapter denying a foreign key by returning
    // NOT_EXPOSED even though the key exists in the underlying registry.
    // The hook must surface undefined (not throw) — same as absent.
    const bridge = makeBridge();
    const store = createMockStore();
    // Expose the key in the mock store's backing data...
    store.expose("other.plugin", "secret", "classified");
    // ...but override get() to return NOT_EXPOSED for this key, simulating
    // the per-plugin store's gate denial.
    const originalGet = store.get.bind(store);
    const NOT_EXPOSED_SENTINEL = Object.freeze({
      exposed: false,
      value: undefined,
    });
    store.get = (pluginId: string, key: string) => {
      if (pluginId === "other.plugin" && key === "secret") {
        return NOT_EXPOSED_SENTINEL;
      }
      return originalGet(pluginId, key);
    };

    const useUntypedData = createPluginDataHook();

    const seen: unknown[] = [];
    function Probe() {
      const [value] = useUntypedData("plugin:other.plugin/secret");
      seen.push(value);
      return null;
    }

    renderWithProviders(bridge, store, <Probe />);

    // The denied key surfaces as undefined — indistinguishable from absent.
    expect(seen[seen.length - 1]).toBeUndefined();
  });
});

// --- Dormant store (null) tests ------------------------------------------

describe("usePluginData — dormant store (plugin not yet activated)", () => {
  it("renders without throwing when the data store is null, returning undefined", () => {
    const bridge = makeBridge();

    const seen: unknown[] = [];
    function Probe() {
      const [value] = usePluginData("theme");
      seen.push(value);
      return <div>{value === undefined ? "dormant" : String(value)}</div>;
    }

    // Pass null store — simulates slot contribution before activation.
    renderWithProviders(bridge, null, <Probe />);

    expect(seen[seen.length - 1]).toBeUndefined();
  });

  it("picks up the real store on re-render without a remount", () => {
    const bridge = makeBridge();
    const store = createMockStore();
    store.expose("test.plugin", "theme", "dark");

    const seen: unknown[] = [];
    function Probe() {
      const [value] = usePluginData("theme");
      seen.push(value);
      return <div>{value === undefined ? "dormant" : String(value)}</div>;
    }

    // Initial render with null store.
    const { rerender } = render(
      <PluginIdContext.Provider value={bridge.pluginId}>
        <PluginBridgeContext.Provider value={bridge}>
          <PluginDataStoreContext.Provider value={null}>
            <Probe />
          </PluginDataStoreContext.Provider>
        </PluginBridgeContext.Provider>
      </PluginIdContext.Provider>
    );

    expect(seen[seen.length - 1]).toBeUndefined();

    // Simulate activation: store appears via context provider change.
    act(() => {
      rerender(
        <PluginIdContext.Provider value={bridge.pluginId}>
          <PluginBridgeContext.Provider value={bridge}>
            <PluginDataStoreContext.Provider value={store}>
              <Probe />
            </PluginDataStoreContext.Provider>
          </PluginBridgeContext.Provider>
        </PluginIdContext.Provider>
      );
    });

    // Should now see the real value without a remount.
    expect(seen[seen.length - 1]).toBe("dark");
  });

  it("setter is a no-op when store is null (does not throw)", () => {
    const bridge = makeBridge();

    let capturedSetter: ((v: string) => void) | null = null;
    function Probe() {
      const [, setValue] = usePluginData("theme");
      capturedSetter = setValue;
      return null;
    }

    renderWithProviders(bridge, null, <Probe />);

    // Calling the setter with no store should not throw.
    expect(() => capturedSetter!("light")).not.toThrow();
  });
});
