// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PluginBridgeContext } from "../_internal";
import {
  useCurrentRepository,
  type RepositoryInfo,
} from "../useCurrentRepository";

import type { PluginBridge } from "../../bridge";

type DataCallback = (value: unknown) => void;

interface MockBridge {
  bridge: PluginBridge;
  // Current value returned by the replay-1 subscription.
  currentRepo: { path: string; name: string } | null;
  // Push a new value to all active data subscribers for "repository.current".
  pushData(value: { path: string; name: string } | null): void;
  disposeCounts: number;
  // When set, data.on() throws this error.
  dataOnError: Error | null;
  log: ReturnType<typeof vi.fn>;
}

function makeBridge(): MockBridge {
  const dataSubs: Set<DataCallback> = new Set();
  let disposeCounts = 0;

  const log = vi.fn();

  const state: MockBridge = {
    bridge: undefined as unknown as PluginBridge,
    currentRepo: null,
    pushData(value) {
      state.currentRepo = value;
      for (const cb of dataSubs) cb(value);
    },
    get disposeCounts() {
      return disposeCounts;
    },
    set disposeCounts(v) {
      disposeCounts = v;
    },
    dataOnError: null,
    log,
  };

  const bridge: PluginBridge = {
    pluginId: "test.plugin",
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
        if (state.dataOnError) throw state.dataOnError;
        const cb = (typeof cbOrArgs === "function" ? cbOrArgs : cbParam) as
          | DataCallback
          | undefined;
        if (!cb) throw new Error("data.on: missing callback");
        dataSubs.add(cb);
        // Replay-1: fire immediately with the current value.
        cb(state.currentRepo);
        return {
          dispose() {
            disposeCounts++;
            dataSubs.delete(cb);
          },
        };
      },
    },
    dispose: vi.fn(),
  } as unknown as PluginBridge;

  state.bridge = bridge;
  return state;
}

function Probe({ onRepo }: { onRepo: (r: RepositoryInfo | null) => void }) {
  const repo = useCurrentRepository();
  onRepo(repo);
  return <div data-testid="probe">{repo ? repo.path : "none"}</div>;
}

function renderWithBridge(
  mock: MockBridge,
  onRepo: (r: RepositoryInfo | null) => void
) {
  return render(
    <PluginBridgeContext.Provider value={mock.bridge}>
      <Probe onRepo={onRepo} />
    </PluginBridgeContext.Provider>
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("useCurrentRepository", () => {
  it("returns null when no repository is open", async () => {
    const mock = makeBridge();
    mock.currentRepo = null;

    const seen: Array<RepositoryInfo | null> = [];
    renderWithBridge(mock, (r) => seen.push(r));

    await act(async () => {
      await Promise.resolve();
    });

    expect(seen[seen.length - 1]).toBeNull();
  });

  it("returns the repository from the replay-1 initial value", async () => {
    const mock = makeBridge();
    mock.currentRepo = { path: "/x", name: "X" };

    const seen: Array<RepositoryInfo | null> = [];
    renderWithBridge(mock, (r) => seen.push(r));

    await act(async () => {
      await Promise.resolve();
    });

    expect(seen[seen.length - 1]).toEqual({ path: "/x", name: "X" });
  });

  it("updates when a new repository value is pushed", async () => {
    const mock = makeBridge();
    mock.currentRepo = null;

    const seen: Array<RepositoryInfo | null> = [];
    renderWithBridge(mock, (r) => seen.push(r));

    await act(async () => {
      await Promise.resolve();
    });

    const next: RepositoryInfo = { path: "/y", name: "Y" };
    await act(async () => {
      mock.pushData(next);
    });

    expect(seen[seen.length - 1]).toEqual(next);
  });

  it("reverts to null when the repository is closed", async () => {
    const mock = makeBridge();
    mock.currentRepo = { path: "/x", name: "X" };

    const seen: Array<RepositoryInfo | null> = [];
    renderWithBridge(mock, (r) => seen.push(r));

    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      mock.pushData(null);
    });

    expect(seen[seen.length - 1]).toBeNull();
  });

  it("disposes the data subscription on unmount", async () => {
    const mock = makeBridge();
    mock.currentRepo = null;

    const seen: Array<RepositoryInfo | null> = [];
    const { unmount } = renderWithBridge(mock, (r) => seen.push(r));

    await act(async () => {
      await Promise.resolve();
    });

    unmount();

    expect(mock.disposeCounts).toBe(1);
  });

  it("degrades to null and logs when data.on throws", async () => {
    const mock = makeBridge();
    mock.dataOnError = new Error('missing grant "data:repository.current"');

    const seen: Array<RepositoryInfo | null> = [];
    renderWithBridge(mock, (r) => seen.push(r));

    await act(async () => {
      await Promise.resolve();
    });

    expect(seen[seen.length - 1]).toBeNull();
    expect(mock.log).toHaveBeenCalled();
    const warnCalls = mock.log.mock.calls.filter(
      (c: unknown[]) => c[0] === "warn"
    );
    expect(warnCalls.length).toBeGreaterThanOrEqual(1);
    const [, msgs] = warnCalls[0];
    expect(Array.isArray(msgs)).toBe(true);
    expect(String((msgs as unknown[])[0])).toContain("useCurrentRepository");
  });
});
