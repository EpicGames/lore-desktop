// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ipcEvent } from "@shared/ipcEvents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createObservabilityRuntime } from "../wiring";

vi.mock("../installedProvider", () => ({
  installedProvider: {
    capabilities: { remote: false, crashUpload: false },
    record: () => undefined,
    setEnabled: () => undefined,
    flush: () => Promise.resolve(),
    shutdown: () => Promise.resolve(),
  },
}));

vi.mock("../../database/database", () => ({
  loadAppSettings: vi.fn(() => ({})),
  saveAppSettings: vi.fn(),
  setStateSaveObserver: vi.fn(),
}));

vi.mock("../../database/consentStore", () => ({
  parseConsentChoice: vi.fn(),
  loadConsentState: vi.fn(() => ({ needsPrompt: true })),
  saveConsentChoice: vi.fn(),
}));

vi.mock("../../fs/readActiveViewRules", () => ({
  readActiveViewRules: vi.fn(async () => ({ status: "absent" })),
}));

vi.mock("@lore-vcs/sdk", () => ({ lore: {} }));

vi.mock("electron", () => ({
  dialog: { showMessageBox: vi.fn() },
  BrowserWindow: { getFocusedWindow: vi.fn() },
}));

type Handler = (event: unknown, ...args: unknown[]) => unknown;

let logsDir: string;
let runtime: ReturnType<typeof createObservabilityRuntime>;
let open: (event: unknown, raw: unknown) => unknown;
let clock: number;

beforeEach(() => {
  logsDir = mkdtempSync(join(tmpdir(), "obs-open-"));
  clock = 1_000;
  runtime = createObservabilityRuntime({
    logsDir,
    log: { warn: vi.fn() },
    confirmGrant: async () => false,
    now: () => clock,
  });
  const handlers: Record<string, Handler> = Object.create(null);
  runtime.initIPC({
    handle: (channel: string, fn: Handler) => {
      handlers[channel] = fn;
    },
    removeHandler: (channel: string) => {
      delete handlers[channel];
    },
    on: vi.fn(),
    removeListener: vi.fn(),
  } as unknown as Electron.IpcMain);
  open = handlers[ipcEvent.OBSERVABILITY_OPERATION_OPEN];
});

afterEach(async () => {
  await runtime.shutdown(0);
  rmSync(logsDir, { recursive: true, force: true });
});

const sender = (id: unknown) => ({ sender: { id } });
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
let nextKey = 0;
// A fresh renderer key per request, as the renderer mints one per open.
const valid = () => ({
  key: `rendererKey${String(nextKey++).padStart(11, "0")}`,
  kind: "switchBranch",
  trigger: "user",
});

function journaled(): Record<string, unknown>[] {
  return readFileSync(join(logsDir, `diagnostics-${process.pid}.jsonl`), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe("operation open channel", () => {
  it("accepts a valid request and registers the key before returning", () => {
    const request = { ...valid(), metaKinds: ["lock", "view"] };
    expect(open(sender(1), request)).toBe(true);
    expect(runtime.operations.owns(1, request.key)).toBe(true);
    expect(runtime.operations.owns(2, request.key)).toBe(false);
    expect(runtime.operations.recordIdFor(1, request.key)).toMatch(UUID);
  });

  it.each([
    ["an unknown kind", { ...valid(), kind: "deleteEverything" }],
    ["a missing kind", { key: "k", trigger: "user" }],
    ["an unknown trigger", { ...valid(), trigger: "cron" }],
    ["metaKinds that is not an array", { ...valid(), metaKinds: "lock" }],
    ["an unknown metaKind", { ...valid(), metaKinds: ["lock", "secrets"] }],
    ["a missing key", { kind: "switchBranch", trigger: "user" }],
    ["a malformed key", { ...valid(), key: "../etc" }],
    ["a prototype-named key", { ...valid(), key: "__proto__.x" }],
    ["null", null],
    ["an array", [valid()]],
    ["a string", "switchBranch"],
  ])("refuses %s", (_label, raw) => {
    expect(open(sender(1), raw)).toBe(false);
    expect(runtime.operations.openCount()).toBe(0);
  });

  it("refuses a duplicate key for the same sender only", () => {
    const request = valid();
    expect(open(sender(1), request)).toBe(true);
    expect(open(sender(1), request)).toBe(false);
    expect(open(sender(2), request)).toBe(true);
    expect(runtime.operations.recordIdFor(1, request.key)).not.toBe(
      runtime.operations.recordIdFor(2, request.key)
    );
  });

  it("refuses a sender without a numeric id", () => {
    expect(open(sender("1"), valid())).toBe(false);
    expect(open(undefined, valid())).toBe(false);
  });

  it("records the cause's minted id and drops unknown or foreign causes", async () => {
    const real = valid();
    const foreign = valid();
    open(sender(1), real);
    open(sender(2), foreign);
    const forged = { ...valid(), cause: "not-an-issued-id" };
    const crossSender = { ...valid(), cause: foreign.key };
    const caused = { ...valid(), cause: real.key };
    for (const request of [forged, crossSender, caused]) {
      expect(open(sender(1), request)).toBe(true);
    }
    const idOf = (key: string) => runtime.operations.recordIdFor(1, key);
    const ids = {
      real: idOf(real.key),
      forged: idOf(forged.key),
      crossSender: idOf(crossSender.key),
      caused: idOf(caused.key),
    };

    await runtime.shutdown(0);

    const records = journaled();
    const byId = (id: unknown) => records.find((r) => r.operationId === id);
    expect(byId(ids.forged)).not.toHaveProperty("cause");
    expect(byId(ids.crossSender)).not.toHaveProperty("cause");
    expect(byId(ids.caused)).toHaveProperty("cause", ids.real);
    const text = JSON.stringify(records);
    for (const r of [real, foreign, forged, crossSender, caused]) {
      expect(text).not.toContain(r.key);
    }
  });

  it("ignores a repository root the renderer supplies", () => {
    const spy = vi.spyOn(runtime.operations, "open");
    open(sender(1), { ...valid(), repositoryRoot: "/etc" });
    expect(spy.mock.calls[0][1].repositoryRoot).toBeUndefined();
  });

  it("never throws, even when the registry does", () => {
    vi.spyOn(runtime.operations, "open").mockImplementation(() => {
      throw new Error("registry");
    });
    let result: unknown = "unset";
    expect(() => {
      result = open(sender(1), valid());
    }).not.toThrow();
    expect(result).toBe(false);
  });

  it("refuses the 33rd open in a burst and accepts again after refill", () => {
    for (let i = 0; i < 32; i++) {
      expect(open(sender(1), valid())).toBe(true);
    }
    expect(open(sender(1), valid())).toBe(false);
    expect(open(sender(2), valid())).toBe(true);
    clock += 125;
    expect(open(sender(1), valid())).toBe(true);
    expect(open(sender(1), valid())).toBe(false);
  });

  it("does no registry or journal work for a refused open", async () => {
    for (let i = 0; i < 32; i++) open(sender(1), valid());
    const spy = vi.spyOn(runtime.operations, "open");
    const before = runtime.operations.openCount();
    const refused = valid();
    expect(open(sender(1), refused)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    expect(runtime.operations.openCount()).toBe(before);
    expect(runtime.operations.owns(1, refused.key)).toBe(false);

    await runtime.shutdown(0);

    expect(journaled().filter((r) => r.kind === "operation")).toHaveLength(32);
  });

  it("drops a sender's bucket and operations when it is destroyed", () => {
    const onDestroyed: Array<() => void> = [];
    const watched = {
      sender: {
        id: 3,
        once: (event: string, fn: () => void) => {
          if (event === "destroyed") onDestroyed.push(fn);
        },
      },
    };
    for (let i = 0; i < 32; i++) open(watched, valid());
    expect(open(watched, valid())).toBe(false);
    expect(runtime.operations.openCount()).toBe(32);
    for (const fn of onDestroyed) fn();
    expect(runtime.operations.openCount()).toBe(0);
    expect(open(watched, valid())).toBe(true);
  });

  it("opens for a sender that cannot be watched", () => {
    const request = valid();
    expect(open({ sender: { id: 4, once: 1, on: "x" } }, request)).toBe(true);
    expect(runtime.operations.owns(4, request.key)).toBe(true);
  });

  it("never throws on a hostile payload", () => {
    const hostile = Object.defineProperty({}, "kind", {
      get() {
        throw new Error("getter");
      },
    });
    expect(() => open(sender(1), hostile)).not.toThrow();
    expect(open(sender(1), hostile)).toBe(false);
  });
});
