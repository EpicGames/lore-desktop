// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for hostEventBridgeMiddleware — the renderer-side single source
// of plugin-event emit. Translates canonical Redux signals into
// host events delivered through the preload binding window.api.emitHostEvent.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { filesTreeLoadFile } from "../../state/actions/filesTreeLoadFile";
import { loreLoadRepository } from "../../state/actions/loreLoadRepository";
import { filesTreeFileOpenedFromCache } from "../../state/slices/filesTreeSlice";

// Capture the emitHostEvent calls from the middleware. window.api is
// installed on the jsdom global before each test so the middleware
// picks it up via window.api.emitHostEvent.
const emitSpy = vi.fn();

function installApi(): void {
  (
    globalThis as unknown as {
      window: { api: { emitHostEvent: (...args: unknown[]) => void } };
    }
  ).window = (
    globalThis as unknown as {
      window: { api: { emitHostEvent: (...args: unknown[]) => void } };
    }
  ).window || {
    api: { emitHostEvent: emitSpy },
  };
  (
    globalThis as unknown as {
      window: { api: { emitHostEvent: (...args: unknown[]) => void } };
    }
  ).window.api = { emitHostEvent: emitSpy };
}

const { createHostEventBridgeMiddleware } =
  await import("../hostEventBridgeMiddleware");

interface TestStore {
  getState: () => unknown;
  dispatch: (action: unknown) => unknown;
}

function buildHarness() {
  const store: TestStore = {
    getState: () => ({}),
    dispatch: vi.fn(),
  };
  const next = vi.fn((action: unknown) => action);
  // The factory creates a fresh middleware instance with its own
  // lastRepoPath state — we use the factory in tests rather than the
  // singleton so each test starts from a clean lastRepoPath === null.
  const middleware = createHostEventBridgeMiddleware();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dispatchAction = middleware(store as any)(next as any);
  return { store, next, dispatchAction };
}

beforeEach(() => {
  emitSpy.mockReset();
  installApi();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("hostEventBridgeMiddleware — repository:*", () => {
  it("initial open (lastRepoPath === null) emits repository:opened only", () => {
    const { dispatchAction } = buildHarness();
    dispatchAction({
      type: loreLoadRepository.fulfilled.type,
      meta: { arg: { path: "/repo/A" } },
      payload: {},
    });
    expect(emitSpy.mock.calls).toEqual([
      ["repository.opened", { path: "/repo/A", name: "A" }],
    ]);
  });

  it("same-path reload emits repository:changed", () => {
    const { dispatchAction } = buildHarness();
    dispatchAction({
      type: loreLoadRepository.fulfilled.type,
      meta: { arg: { path: "/repo/A" } },
      payload: {},
    });
    emitSpy.mockClear();
    dispatchAction({
      type: loreLoadRepository.fulfilled.type,
      meta: { arg: { path: "/repo/A" } },
      payload: {},
    });
    expect(emitSpy.mock.calls).toEqual([
      ["repository.changed", { path: "/repo/A" }],
    ]);
  });

  it("different-path reload emits closed(old) then opened(new) in order", () => {
    const { dispatchAction } = buildHarness();
    dispatchAction({
      type: loreLoadRepository.fulfilled.type,
      meta: { arg: { path: "/repo/A" } },
      payload: {},
    });
    emitSpy.mockClear();
    dispatchAction({
      type: loreLoadRepository.fulfilled.type,
      meta: { arg: { path: "/repo/B" } },
      payload: {},
    });
    expect(emitSpy.mock.calls).toEqual([
      ["repository.closed", { path: "/repo/A" }],
      ["repository.opened", { path: "/repo/B", name: "B" }],
    ]);
  });

  it("the full sequence", () => {
    const { dispatchAction } = buildHarness();
    dispatchAction({
      type: loreLoadRepository.fulfilled.type,
      meta: { arg: { path: "/repo/A" } },
      payload: {},
    });
    dispatchAction({
      type: loreLoadRepository.fulfilled.type,
      meta: { arg: { path: "/repo/A" } },
      payload: {},
    });
    dispatchAction({
      type: loreLoadRepository.fulfilled.type,
      meta: { arg: { path: "/repo/B" } },
      payload: {},
    });
    expect(emitSpy.mock.calls).toEqual([
      ["repository.opened", { path: "/repo/A", name: "A" }],
      ["repository.changed", { path: "/repo/A" }],
      ["repository.closed", { path: "/repo/A" }],
      ["repository.opened", { path: "/repo/B", name: "B" }],
    ]);
  });

  it("a fresh middleware instance has lastRepoPath === null (initial-open semantics again)", () => {
    const a = buildHarness();
    a.dispatchAction({
      type: loreLoadRepository.fulfilled.type,
      meta: { arg: { path: "/repo/X" } },
      payload: {},
    });
    expect(emitSpy.mock.calls).toEqual([
      ["repository.opened", { path: "/repo/X", name: "X" }],
    ]);
    emitSpy.mockClear();

    const b = buildHarness();
    b.dispatchAction({
      type: loreLoadRepository.fulfilled.type,
      meta: { arg: { path: "/repo/Y" } },
      payload: {},
    });
    expect(emitSpy.mock.calls).toEqual([
      ["repository.opened", { path: "/repo/Y", name: "Y" }],
    ]);
  });

  it("rejected loreLoadRepository does not emit", () => {
    const { dispatchAction } = buildHarness();
    dispatchAction({
      type: loreLoadRepository.rejected.type,
      meta: { arg: { path: "/repo/A" } },
      error: { message: "x" },
    });
    expect(emitSpy).not.toHaveBeenCalled();
  });

  it("loreLoadRepository.fulfilled with no meta.arg.path is skipped (defensive)", () => {
    const { dispatchAction } = buildHarness();
    dispatchAction({
      type: loreLoadRepository.fulfilled.type,
      meta: { arg: {} },
      payload: {},
    });
    expect(emitSpy).not.toHaveBeenCalled();
  });
});

describe("hostEventBridgeMiddleware — file:*", () => {
  it("filesTreeLoadFile.fulfilled emits file.opened with { path, name }", () => {
    const { dispatchAction } = buildHarness();
    dispatchAction({
      type: filesTreeLoadFile.fulfilled.type,
      meta: { arg: { path: "/repo/dir/file.ts" } },
      payload: {},
    });
    expect(emitSpy.mock.calls).toEqual([
      ["file.opened", { path: "/repo/dir/file.ts", name: "file.ts" }],
    ]);
  });

  it("filesTreeFileOpenedFromCache emits file.opened identically to a real load", () => {
    const { dispatchAction } = buildHarness();
    dispatchAction(filesTreeFileOpenedFromCache({ path: "/repo/dir/file.ts" }));
    expect(emitSpy.mock.calls).toEqual([
      ["file.opened", { path: "/repo/dir/file.ts", name: "file.ts" }],
    ]);
  });

  it("filesTreeLoadFile rejected does not emit", () => {
    const { dispatchAction } = buildHarness();
    dispatchAction({
      type: filesTreeLoadFile.rejected.type,
      meta: { arg: { path: "/repo/missing" } },
      error: { message: "x" },
    });
    expect(emitSpy).not.toHaveBeenCalled();
  });

  it("does not emit file:closed — no current Redux signal", () => {
    // Whatever actions we dispatch, file:closed should never appear.
    const { dispatchAction } = buildHarness();
    dispatchAction({ type: "some/other/action" });
    dispatchAction({
      type: filesTreeLoadFile.fulfilled.type,
      meta: { arg: { path: "/x" } },
      payload: {},
    });
    const types = emitSpy.mock.calls.map((c) => c[0]);
    expect(types).not.toContain("file.closed");
  });
});

describe("hostEventBridgeMiddleware — pass-through", () => {
  it("calls next(action) for every action", () => {
    const { next, dispatchAction } = buildHarness();
    const a = { type: "x" };
    const b = {
      type: filesTreeLoadFile.fulfilled.type,
      meta: { arg: { path: "/x" } },
      payload: {},
    };
    dispatchAction(a);
    dispatchAction(b);
    expect(next).toHaveBeenCalledTimes(2);
    expect(next).toHaveBeenNthCalledWith(1, a);
    expect(next).toHaveBeenNthCalledWith(2, b);
  });
});
