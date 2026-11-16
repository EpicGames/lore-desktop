// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { collectDescendants, treeKill } from "./treeKill";

const { spawnMock, spawnSyncMock } = vi.hoisted(() => ({
  spawnMock: vi.fn(),
  spawnSyncMock: vi.fn(),
}));

vi.mock("node:child_process", () => ({
  spawn: spawnMock,
  spawnSync: spawnSyncMock,
}));

vi.mock("electron-log", () => ({
  default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

// Minimal UtilityProcess stand-in: treeKill only reads pid and calls kill().
function fakeChild(pid: number | undefined) {
  const kill = vi.fn(() => true);
  const child = { pid, kill } as unknown as Electron.UtilityProcess;
  return { child, kill };
}

// spawn() returns a ChildProcess; treeKill only attaches an "error" listener.
function fakeSpawned() {
  const listeners: Record<string, (err: Error) => void> = Object.create(null);
  return {
    on: vi.fn((event: string, cb: (err: Error) => void) => {
      listeners[event] = cb;
    }),
    emitError: (err: Error) => listeners.error?.(err),
  };
}

const realPlatform = process.platform;
function setPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", {
    value: platform,
    configurable: true,
  });
}

// `ps -A -o pid=,ppid=` output.
const psTable = (rows: Array<[number, number]>) => ({
  status: 0,
  stdout: rows.map(([pid, ppid]) => `  ${pid}  ${ppid}`).join("\n"),
  error: undefined,
});

beforeEach(() => {
  spawnMock.mockReset();
  spawnSyncMock.mockReset();
  // Default: worker has no children, so POSIX tests that don't care about the
  // walk behave like a plain kill().
  spawnSyncMock.mockReturnValue(psTable([[4242, 1]]));
});
afterEach(() => {
  setPlatform(realPlatform);
  vi.restoreAllMocks();
});

describe("treeKill", () => {
  it("on Windows, taskkills the whole process tree by pid and skips kill()", () => {
    setPlatform("win32");
    spawnMock.mockReturnValue(fakeSpawned());
    const { child, kill } = fakeChild(4242);

    treeKill(child);

    expect(spawnMock).toHaveBeenCalledWith(
      "taskkill",
      ["/pid", "4242", "/T", "/F"],
      { stdio: "ignore" }
    );
    // taskkill /F already reaps the root pid, so kill() must not also run.
    expect(kill).not.toHaveBeenCalled();
  });

  it("on Windows without a pid, falls back to kill() and never taskkills", () => {
    setPlatform("win32");
    const { child, kill } = fakeChild(undefined);

    treeKill(child);

    expect(spawnMock).not.toHaveBeenCalled();
    expect(kill).toHaveBeenCalledTimes(1);
  });

  it("on macOS/Linux, calls kill() and never taskkills", () => {
    setPlatform("darwin");
    const { child, kill } = fakeChild(4242);

    treeKill(child);

    expect(spawnMock).not.toHaveBeenCalled();
    expect(kill).toHaveBeenCalledTimes(1);
  });

  it("falls back to kill() if taskkill spawn throws on Windows", () => {
    setPlatform("win32");
    spawnMock.mockImplementation(() => {
      throw new Error("ENOENT");
    });
    const { child, kill } = fakeChild(4242);

    treeKill(child);

    expect(spawnMock).toHaveBeenCalledTimes(1);
    expect(kill).toHaveBeenCalledTimes(1);
  });

  // A taskkill that fails to LAUNCH reports it as an async "error" event, not a
  // throw. Unlistened, Node treats it as unhandled and takes the process down —
  // during cancel/shutdown, the worst possible time.
  it("listens for the taskkill error event and falls back to kill()", () => {
    setPlatform("win32");
    const spawned = fakeSpawned();
    spawnMock.mockReturnValue(spawned);
    const { child, kill } = fakeChild(4242);

    treeKill(child);

    expect(spawned.on).toHaveBeenCalledWith("error", expect.any(Function));
    expect(kill).not.toHaveBeenCalled();

    spawned.emitError(new Error("spawn taskkill ENOENT"));

    expect(kill).toHaveBeenCalledTimes(1);
  });

  it("does not rethrow if the post-error fallback kill() also throws", () => {
    setPlatform("win32");
    const spawned = fakeSpawned();
    spawnMock.mockReturnValue(spawned);
    const { child, kill } = fakeChild(4242);
    kill.mockImplementation(() => {
      throw new Error("already dead");
    });

    treeKill(child);

    expect(() =>
      spawned.emitError(new Error("spawn taskkill ENOENT"))
    ).not.toThrow();
  });

  // Windows reaches the POSIX branch only when taskkill itself failed. `ps`
  // doesn't exist there, so the walk must not run.
  it("never reads the process table on Windows", () => {
    setPlatform("win32");
    spawnMock.mockImplementation(() => {
      throw new Error("ENOENT");
    });
    const { child, kill } = fakeChild(4242);

    treeKill(child);

    expect(spawnSyncMock).not.toHaveBeenCalled();
    expect(kill).toHaveBeenCalledTimes(1);
  });
});

describe("collectDescendants", () => {
  // ps rows are "pid ppid"; 100 is the worker.
  const table = (rows: Array<[number, number]>) =>
    rows.map(([pid, ppid]) => `  ${pid}  ${ppid}`).join("\n");

  it("returns descendants deepest first", () => {
    // 100 -> 200 -> 300, and 100 -> 201
    const out = collectDescendants(
      100,
      table([
        [1, 0],
        [100, 1],
        [200, 100],
        [300, 200],
        [201, 100],
        [999, 1],
      ])
    );
    // 300 must precede its parent 200 so nothing is re-parented mid-walk.
    expect(out.indexOf(300)).toBeLessThan(out.indexOf(200));
    expect(out.sort()).toEqual([200, 201, 300]);
  });

  it("excludes the root and unrelated processes", () => {
    const out = collectDescendants(
      100,
      table([
        [100, 1],
        [200, 100],
        [500, 1],
        [501, 500],
      ])
    );
    expect(out).toEqual([200]);
  });

  it("returns nothing when the worker has no children", () => {
    expect(
      collectDescendants(
        100,
        table([
          [100, 1],
          [500, 1],
        ])
      )
    ).toEqual([]);
  });

  it("ignores malformed rows and a torn snapshot implying a cycle", () => {
    const out = collectDescendants(
      100,
      ["  100  1", "garbage", "", "  200  100", "  100  200"].join("\n")
    );
    expect(out).toEqual([200]);
  });
});

describe("treeKill on POSIX with descendants", () => {
  it("SIGKILLs the worker's descendants before killing the worker", () => {
    setPlatform("darwin");
    spawnSyncMock.mockReturnValue({
      status: 0,
      error: undefined,
      stdout: ["  4242  1", "  5000  4242", "  5001  5000"].join("\n"),
    });
    const killSpy = vi.spyOn(process, "kill").mockImplementation(() => true);
    const { child, kill } = fakeChild(4242);

    treeKill(child);

    expect(killSpy.mock.calls.map((c) => c[0])).toEqual([5001, 5000]);
    expect(killSpy.mock.calls.every((c) => c[1] === "SIGKILL")).toBe(true);
    expect(kill).toHaveBeenCalledTimes(1);
  });

  it("still kills the worker when the process table cannot be read", () => {
    setPlatform("darwin");
    spawnSyncMock.mockReturnValue({
      status: 1,
      error: new Error("ps missing"),
      stdout: "",
    });
    const { child, kill } = fakeChild(4242);

    treeKill(child);

    expect(kill).toHaveBeenCalledTimes(1);
  });

  it("treats an already-dead descendant (ESRCH) as success", () => {
    setPlatform("darwin");
    spawnSyncMock.mockReturnValue({
      status: 0,
      error: undefined,
      stdout: ["  4242  1", "  5000  4242"].join("\n"),
    });
    vi.spyOn(process, "kill").mockImplementation(() => {
      throw Object.assign(new Error("no such process"), { code: "ESRCH" });
    });
    const { child, kill } = fakeChild(4242);

    expect(() => treeKill(child)).not.toThrow();
    expect(kill).toHaveBeenCalledTimes(1);
  });

  it("never signals init or the main process itself", () => {
    setPlatform("darwin");
    spawnSyncMock.mockReturnValue({
      status: 0,
      error: undefined,
      stdout: ["  4242  1", `  ${process.pid}  4242`, "  1  4242"].join("\n"),
    });
    const killSpy = vi.spyOn(process, "kill").mockImplementation(() => true);
    const { child } = fakeChild(4242);

    treeKill(child);

    expect(killSpy).not.toHaveBeenCalled();
  });
});
