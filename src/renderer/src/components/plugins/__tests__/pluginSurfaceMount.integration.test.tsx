// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Integration test — surface mount + bridge identity propagation.
//
// SCOPE — covered, for real:
//   - PluginSurfaceRenderer, pluginBridgeRegistry, the SDK's
//     PluginBridgeContext provider, and the useBridge/useCurrentRepository
//     hooks (imported from SDK source so both sides share one context object)
//   - that each surface resolves ITS OWN plugin's bridge and the two are
//     never crossed
//
// NOT covered — the data plane. `bridge.data.on` here is a synthetic object
// defined in this file (createSyntheticBridge), backed by a local
// `dataSubs` Set, and the PerPluginDataStore is makeStubStore(). What the
// "reacts to updates" tests exercise is the HOOK's reaction to a callback
// being invoked — not pluginDataStoreAdapter, not rendererBridge, and not
// any cross-process traffic.
//
// Falsified, not assumed: stubbing PerPluginDataStore.subscribe in
// pluginDataStoreAdapter.ts to return a no-op leaves all 7 tests here GREEN
// while pluginDataStoreAdapter.test.ts fails 19. Do not credit this file
// with data-plane coverage.
//
// The real data plane is covered by
// src/renderer/src/plugins/__tests__/pluginDataStoreAdapter.test.ts.
//
// Unlike PluginSurfaceRenderer.test.tsx and useCurrentRepository.test.tsx
// (hook in isolation), this suite wires the two together: the hook runs
// inside a lazy surface mounted via PluginSurfaceRenderer against a synthetic
// PluginBridge, proving bridge identity propagates through the
// PluginBridgeContext provider.
import { lazySlot } from "@lore-vcs/desktop-plugins-sdk";
import { useBridge } from "@lore-vcs/desktop-plugins-sdk/internal";
import {
  __resetPluginBridgeRegistryForTests,
  registerPluginBridge,
} from "@renderer/plugins/pluginBridgeRegistry";
import {
  __resetPluginDataStoreRegistryForTests,
  registerPluginDataStore,
} from "@renderer/plugins/pluginDataStoreRegistry";
import { __resetPluginErrorListenerForTests } from "@renderer/plugins/pluginErrorListener";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Import the hook from source (not from the package's dist). The host's
// PluginSurfaceRenderer injects the bridge into the SDK's SOURCE
// `PluginBridgeContext` (via the `@lore-vcs/desktop-plugins-sdk/internal` alias). If the
// hook were imported through the package's public `exports` it would bind
// to the dist copy of `_internal`, which is a DIFFERENT module instance
// and holds a different `createContext()` object — so `useBridge()` would
// never see the provider. Importing the source file directly keeps both
// sides on the same context.
import { useCurrentRepository } from "../../../../../../packages/plugin-sdk/src/react/useCurrentRepository";
import {
  PluginSurfaceRenderer,
  __resetLazyPluginSurfaceCacheForTests,
} from "../PluginSurfaceRenderer";

import type { PluginBridge } from "@lore-vcs/desktop-plugins-sdk";
import type { ContributionEntry } from "@renderer/plugins/contributionRegistry";
import type { PerPluginDataStore } from "@renderer/plugins/pluginDataStoreAdapter";
import type { ComponentType } from "react";

const NOT_EXPOSED = Object.freeze({ exposed: false, value: undefined });

function makeStubStore(): PerPluginDataStore {
  return {
    get: () => NOT_EXPOSED,
    subscribe: () => () => {},
    set: () => {},
    trackHandle: () => {},
    handleDataSubNext: () => {},
    handleDataSubEnd: () => {},
    getAsync: () => Promise.resolve(NOT_EXPOSED),
    handleDataNext: () => {},
    handleDataError: () => {},
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    onKeyEnd: () => ({ dispose() {} }),
    dispose: () => {},
  };
}

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

type DataCallback = (value: unknown) => void;

interface SyntheticBridgeHandle {
  bridge: PluginBridge;
  // Push a new value to all active data subscribers for "repository.current".
  pushData: (value: { path: string; name: string } | null) => void;
  // Set the current repo value (used as the replay-1 initial value).
  setCurrentRepo: (v: { path: string; name: string } | null) => void;
  // Install a data.on() error — the bridge will throw when the surface
  // tries to subscribe to the data key.
  setDataOnError: (err: Error) => void;
  // Spies for assertions.
  log: ReturnType<typeof vi.fn>;
}

function createSyntheticBridge(pluginId: string): SyntheticBridgeHandle {
  registerPluginDataStore(pluginId, makeStubStore());
  const dataSubs: Set<DataCallback> = new Set();
  let dataOnError: Error | null = null;

  let currentRepo: { path: string; name: string } | null = null;

  const pushData = (value: { path: string; name: string } | null) => {
    currentRepo = value;
    for (const cb of dataSubs) cb(value);
  };

  const setCurrentRepo = (v: { path: string; name: string } | null) => {
    currentRepo = v;
  };

  const setDataOnError = (err: Error) => {
    dataOnError = err;
  };

  const log = vi.fn();

  const bridge: PluginBridge = {
    pluginId,
    log,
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
      on(key: string, cbOrArgs: unknown, cbParam?: unknown) {
        if (dataOnError) throw dataOnError;
        const cb = (typeof cbOrArgs === "function" ? cbOrArgs : cbParam) as
          | DataCallback
          | undefined;
        if (!cb) throw new Error("data.on: missing callback");
        dataSubs.add(cb);
        // Replay-1: fire immediately with the current value.
        cb(currentRepo);
        return {
          dispose() {
            dataSubs.delete(cb);
          },
        };
      },
    },
    dispose: vi.fn(),
  } as unknown as PluginBridge;

  return { bridge, pushData, setCurrentRepo, setDataOnError, log };
}

function makeEntry(
  pluginId: string,
  pageId: string,
  body: unknown = () => null
): ContributionEntry {
  return {
    pluginId,
    component: body,
    mode: "page",
    pageId,
    nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
  };
}

// Declares the body the way a plugin declares a lazy page, so mounting goes
// through the host's real lazySlot resolution (and its Suspense timing).
function lazyBody(Comp: ComponentType<Record<string, unknown>>) {
  return lazySlot(async () => ({ default: Comp }));
}

// React.lazy resolves a dynamic import after one microtask + a render pass.
// The data-plane replay fires synchronously during the effect, but React
// batches state updates — flush with two microtasks to cover both.
async function flushAsync(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  __resetPluginBridgeRegistryForTests();
  __resetPluginDataStoreRegistryForTests();
  __resetLazyPluginSurfaceCacheForTests();
  __resetPluginErrorListenerForTests();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("surface mount + bridge identity", () => {
  it("two surfaces from the same plugin receive the exact same bridge instance", async () => {
    const pluginId = "@urc/alpha";
    const { bridge } = createSyntheticBridge(pluginId);
    registerPluginBridge(pluginId, bridge);

    const seen: { alpha1: PluginBridge | null; alpha2: PluginBridge | null } = {
      alpha1: null,
      alpha2: null,
    };

    function SurfaceOne() {
      seen.alpha1 = useBridge();
      return <div data-testid="w1">ok</div>;
    }
    function SurfaceTwo() {
      seen.alpha2 = useBridge();
      return <div data-testid="w2">ok</div>;
    }

    const entry1 = makeEntry(pluginId, "w1", lazyBody(SurfaceOne));
    const entry2 = makeEntry(pluginId, "w2", lazyBody(SurfaceTwo));

    render(
      <>
        <PluginSurfaceRenderer pluginId={pluginId} entry={entry1} />
        <PluginSurfaceRenderer pluginId={pluginId} entry={entry2} />
      </>
    );
    await flushAsync();

    expect(screen.getByTestId("w1")).toBeTruthy();
    expect(screen.getByTestId("w2")).toBeTruthy();
    expect(seen.alpha1).toBe(bridge);
    expect(seen.alpha2).toBe(bridge);
    expect(seen.alpha1).toBe(seen.alpha2);
  });

  it("surfaces from different plugins receive their respective bridges (never crossed)", async () => {
    const pluginA = "@urc/alpha";
    const pluginB = "@urc/beta";
    const { bridge: bridgeA } = createSyntheticBridge(pluginA);
    const { bridge: bridgeB } = createSyntheticBridge(pluginB);
    registerPluginBridge(pluginA, bridgeA);
    registerPluginBridge(pluginB, bridgeB);

    let seenA: PluginBridge | null = null;
    let seenB: PluginBridge | null = null;

    function SurfaceA() {
      seenA = useBridge();
      return <div data-testid="a">a</div>;
    }
    function SurfaceB() {
      seenB = useBridge();
      return <div data-testid="b">b</div>;
    }

    const entryA = makeEntry(pluginA, "w1", lazyBody(SurfaceA));
    const entryB = makeEntry(pluginB, "w1", lazyBody(SurfaceB));

    render(
      <>
        <PluginSurfaceRenderer pluginId={pluginA} entry={entryA} />
        <PluginSurfaceRenderer pluginId={pluginB} entry={entryB} />
      </>
    );
    await flushAsync();

    expect(seenA).toBe(bridgeA);
    expect(seenB).toBe(bridgeB);
    expect(seenA).not.toBe(seenB);
  });
});

describe("surface mount + useCurrentRepository", () => {
  function RepoProbe() {
    const repo = useCurrentRepository();
    return <div data-testid="repo">{repo?.name ?? "None"}</div>;
  }

  it("renders the repo name from the synthetic bridge's replay-1 initial value", async () => {
    const pluginId = "@urc/alpha";
    const handle = createSyntheticBridge(pluginId);
    handle.setCurrentRepo({ path: "/x", name: "X" });
    registerPluginBridge(pluginId, handle.bridge);
    const entry = makeEntry(pluginId, "probe", lazyBody(RepoProbe));

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    await waitFor(() => {
      expect(screen.getByTestId("repo").textContent).toBe("X");
    });
  });

  it("renders 'None' when the host reports no active repository", async () => {
    const pluginId = "@urc/alpha";
    const handle = createSyntheticBridge(pluginId);
    handle.setCurrentRepo(null);
    registerPluginBridge(pluginId, handle.bridge);
    const entry = makeEntry(pluginId, "probe", lazyBody(RepoProbe));

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    expect(screen.getByTestId("repo").textContent).toBe("None");
  });

  it("reacts to a synthetic bridge data callback (repository opened)", async () => {
    const pluginId = "@urc/alpha";
    const handle = createSyntheticBridge(pluginId);
    handle.setCurrentRepo(null);
    registerPluginBridge(pluginId, handle.bridge);
    const entry = makeEntry(pluginId, "probe", lazyBody(RepoProbe));

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    expect(screen.getByTestId("repo").textContent).toBe("None");

    await act(async () => {
      handle.pushData({ path: "/y", name: "Y" });
    });

    await waitFor(() => {
      expect(screen.getByTestId("repo").textContent).toBe("Y");
    });
  });

  it("reacts to a synthetic bridge data callback (repository closed) by reverting to 'None'", async () => {
    const pluginId = "@urc/alpha";
    const handle = createSyntheticBridge(pluginId);
    handle.setCurrentRepo({ path: "/y", name: "Y" });
    registerPluginBridge(pluginId, handle.bridge);
    const entry = makeEntry(pluginId, "probe", lazyBody(RepoProbe));

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    await waitFor(() => {
      expect(screen.getByTestId("repo").textContent).toBe("Y");
    });

    await act(async () => {
      handle.pushData(null);
    });

    await waitFor(() => {
      expect(screen.getByTestId("repo").textContent).toBe("None");
    });
  });

  it("degrades gracefully and logs warn when the plugin lacks the data grant", async () => {
    const pluginId = "@urc/alpha";
    const handle = createSyntheticBridge(pluginId);
    handle.setCurrentRepo(null);
    handle.setDataOnError(
      new Error("denied: missing grant data:repository.current")
    );
    registerPluginBridge(pluginId, handle.bridge);
    const entry = makeEntry(pluginId, "probe", lazyBody(RepoProbe));

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    // Subtree should still mount and fall to null without crashing.
    expect(screen.getByTestId("repo").textContent).toBe("None");
    // The hook logs each denial via bridge.log("warn", ...).
    const warnCalls = handle.log.mock.calls.filter(
      (c: unknown[]) => c[0] === "warn"
    );
    expect(warnCalls.length).toBeGreaterThanOrEqual(1);
    const [, msgs] = warnCalls[0];
    expect(Array.isArray(msgs)).toBe(true);
    expect(String((msgs as unknown[])[0])).toContain("useCurrentRepository");
  });
});
