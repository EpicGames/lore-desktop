// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ipcEvent } from "@shared/ipcEvents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  loadConsentState,
  saveConsentChoice,
} from "../../database/consentStore";
import { createObservabilityRuntime } from "../wiring";

import type * as ConsentStoreModule from "../../database/consentStore";
import type { ObservabilityConsentState } from "@shared/observability";

const fake = vi.hoisted(() => ({
  provider: {
    capabilities: { remote: true, crashUpload: false },
    startSession: () => undefined,
    endSession: () => undefined,
    event: () => undefined,
    metric: () => undefined,
    reportError: () => undefined,
    record: (_r: unknown): void => undefined,
    crashReporterOptions: () => undefined,
    setEnabled: (_enabled: boolean): void => undefined,
    flush: (): Promise<void> => Promise.resolve(),
    shutdown: (_ms: number): Promise<void> => Promise.resolve(),
  },
}));

vi.mock("../installedProvider", () => ({ installedProvider: fake.provider }));

// The real consentStore pulls in better-sqlite3 through database.ts; only its
// parser is wanted here.
vi.mock("../../database/database", () => ({
  loadAppSettings: vi.fn(() => ({})),
  saveAppSettings: vi.fn(),
}));

vi.mock("../../database/consentStore", async (importActual) => {
  const actual = await importActual<typeof ConsentStoreModule>();
  return {
    parseConsentChoice: actual.parseConsentChoice,
    loadConsentState: vi.fn(),
    saveConsentChoice: vi.fn(),
  };
});

vi.mock("../../fs/readActiveViewRules", () => ({
  readActiveViewRules: vi.fn(async () => ({ status: "absent" })),
}));

vi.mock("@lore-vcs/sdk", () => ({ lore: {} }));

vi.mock("electron", () => ({
  dialog: { showMessageBox: vi.fn() },
  BrowserWindow: { getFocusedWindow: vi.fn() },
}));

type Handler = (event: unknown, ...args: unknown[]) => unknown;

function fakeIpcMain() {
  const handlers: Record<string, Handler> = Object.create(null);
  const listeners: Record<string, unknown> = Object.create(null);
  const ipcMain = {
    handlers,
    listeners,
    handle: vi.fn((channel: string, fn: Handler) => {
      handlers[channel] = fn;
    }),
    removeHandler: vi.fn((channel: string) => {
      delete handlers[channel];
    }),
    on: vi.fn((channel: string, fn: unknown) => {
      listeners[channel] = fn;
      return ipcMain;
    }),
    removeListener: vi.fn((channel: string, fn: unknown) => {
      if (listeners[channel] === fn) delete listeners[channel];
      return ipcMain;
    }),
  };
  return ipcMain;
}

type FakeIpcMain = ReturnType<typeof fakeIpcMain>;

const consent = (
  choice: "granted" | "denied" | undefined,
  needsPrompt: boolean
): ObservabilityConsentState => ({
  choice,
  dataListVersion: needsPrompt ? undefined : 1,
  needsPrompt,
});

let logsDir: string;
let runtimes: Array<ReturnType<typeof createObservabilityRuntime>>;

function setup(
  opts: { remote?: boolean; confirmGrant?: () => Promise<boolean> } = {}
) {
  fake.provider.capabilities.remote = opts.remote ?? true;
  const log = { warn: vi.fn() };
  const confirmGrant = vi.fn(opts.confirmGrant ?? (async () => true));
  const runtime = createObservabilityRuntime({ logsDir, log, confirmGrant });
  runtimes.push(runtime);
  const ipcMain = fakeIpcMain();
  return { runtime, ipcMain, log, confirmGrant };
}

function init(runtime: ReturnType<typeof setup>["runtime"], ipc: FakeIpcMain) {
  runtime.initIPC(ipc as unknown as Electron.IpcMain);
}

function invoke(ipc: FakeIpcMain, channel: string, ...args: unknown[]) {
  const handler = ipc.handlers[channel];
  if (!handler) throw new Error(`no handler for ${channel}`);
  return handler({}, ...args);
}

function runCommand(
  runtime: ReturnType<typeof setup>["runtime"],
  commandId: string
) {
  const { timeline } = runtime;
  // The timeline's own clock: marks far from it are discarded as clock skew.
  const now = performance.timeOrigin + performance.now();
  const recordId = timeline.start(commandId, {
    command: "branchList",
    lane: "in-process",
    correlationId: `corr-${commandId}`,
    receivedAt: now,
  });
  timeline.mark(commandId, "dispatched");
  timeline.end(commandId, { status: 0, cancelled: false });
  timeline.handled(commandId, now + 1);
  return recordId;
}

function journalCommandIds(): string[] {
  const file = join(logsDir, `diagnostics-${process.pid}.jsonl`);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { commandId?: string })
    .map((r) => r.commandId ?? "");
}

const providerRecordIds = () =>
  vi
    .mocked(fake.provider.record)
    .mock.calls.map(([r]) => (r as { commandId?: string }).commandId);

beforeEach(() => {
  logsDir = mkdtempSync(join(tmpdir(), "obs-wiring-"));
  runtimes = [];
  vi.spyOn(fake.provider, "record");
  vi.spyOn(fake.provider, "setEnabled");
  vi.spyOn(fake.provider, "shutdown");
  vi.mocked(loadConsentState).mockReturnValue(consent(undefined, true));
  vi.mocked(saveConsentChoice).mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(loadConsentState).mockReset();
  vi.mocked(saveConsentChoice).mockReset();
  // Releases the module-level recordIPC registration between tests.
  for (const runtime of runtimes) await runtime.shutdown(0);
  rmSync(logsDir, { recursive: true, force: true });
});

describe("consent handlers", () => {
  it("CONSENT_GET returns the stored consent state", async () => {
    const { runtime, ipcMain } = setup();
    init(runtime, ipcMain);
    const stored = consent("denied", false);
    vi.mocked(loadConsentState).mockReturnValue(stored);

    expect(await invoke(ipcMain, ipcEvent.OBSERVABILITY_CONSENT_GET)).toEqual(
      stored
    );
  });

  it.each([true, false])("CAPABILITIES reports remote: %s", async (remote) => {
    const { runtime, ipcMain } = setup({ remote });
    init(runtime, ipcMain);

    expect(await invoke(ipcMain, ipcEvent.OBSERVABILITY_CAPABILITIES)).toEqual({
      remote,
    });
  });

  it("CONSENT_SET granted saves the choice and enables the provider", async () => {
    const { runtime, ipcMain } = setup({ remote: true });
    init(runtime, ipcMain);
    vi.mocked(fake.provider.setEnabled).mockClear();

    await invoke(ipcMain, ipcEvent.OBSERVABILITY_CONSENT_SET, "granted");

    expect(saveConsentChoice).toHaveBeenCalledWith("granted");
    expect(fake.provider.setEnabled).toHaveBeenCalledWith(true);
  });

  it("CONSENT_SET denied disables the provider before the handler returns", async () => {
    const { runtime, ipcMain } = setup({ remote: true });
    init(runtime, ipcMain);
    await invoke(ipcMain, ipcEvent.OBSERVABILITY_CONSENT_SET, "granted");
    vi.mocked(fake.provider.setEnabled).mockClear();
    const stored = consent("denied", false);
    vi.mocked(loadConsentState).mockReturnValue(stored);

    const result = invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "denied"
    );

    expect(result).not.toBeInstanceOf(Promise);
    expect(result).toEqual({ state: stored, saved: true });
    expect(saveConsentChoice).toHaveBeenLastCalledWith("denied");
    expect(fake.provider.setEnabled).toHaveBeenCalledTimes(1);
    expect(fake.provider.setEnabled).toHaveBeenCalledWith(false);
  });

  it("disables the provider before saving denied", () => {
    const { runtime, ipcMain } = setup({ remote: true });
    init(runtime, ipcMain);
    vi.mocked(fake.provider.setEnabled).mockClear();
    let disabledBeforeSave: unknown[][] = [];
    vi.mocked(saveConsentChoice).mockImplementation(() => {
      disabledBeforeSave = [...vi.mocked(fake.provider.setEnabled).mock.calls];
    });

    invoke(ipcMain, ipcEvent.OBSERVABILITY_CONSENT_SET, "denied");

    expect(saveConsentChoice).toHaveBeenCalledWith("denied");
    expect(disabledBeforeSave).toEqual([[false]]);
  });

  it("stops forwarding records as soon as consent is withdrawn", async () => {
    const { runtime, ipcMain } = setup({ remote: true });
    init(runtime, ipcMain);
    await invoke(ipcMain, ipcEvent.OBSERVABILITY_CONSENT_SET, "granted");
    const before = runCommand(runtime, "before");

    invoke(ipcMain, ipcEvent.OBSERVABILITY_CONSENT_SET, "denied");
    runCommand(runtime, "after");

    expect(providerRecordIds()).toEqual([before]);
  });

  it.each([["yes"], [1], [null], [{ choice: "granted" }], [undefined]])(
    "CONSENT_SET ignores the invalid value %j",
    async (value) => {
      const { runtime, ipcMain, log, confirmGrant } = setup({ remote: true });
      init(runtime, ipcMain);
      vi.mocked(fake.provider.setEnabled).mockClear();

      const result = await invoke(
        ipcMain,
        ipcEvent.OBSERVABILITY_CONSENT_SET,
        value
      );

      expect(result).toEqual({ state: consent(undefined, true), saved: false });
      expect(saveConsentChoice).not.toHaveBeenCalled();
      expect(fake.provider.setEnabled).not.toHaveBeenCalled();
      expect(confirmGrant).not.toHaveBeenCalled();
      expect(log.warn).toHaveBeenCalled();
    }
  );

  it.each(["granted", "denied"])(
    "CONSENT_SET ignores %s without a remote provider",
    async (value) => {
      const { runtime, ipcMain, confirmGrant } = setup({ remote: false });
      init(runtime, ipcMain);
      vi.mocked(fake.provider.setEnabled).mockClear();

      const result = await invoke(
        ipcMain,
        ipcEvent.OBSERVABILITY_CONSENT_SET,
        value
      );

      expect(result).toEqual({ state: consent(undefined, true), saved: false });
      expect(saveConsentChoice).not.toHaveBeenCalled();
      expect(fake.provider.setEnabled).not.toHaveBeenCalled();
      expect(confirmGrant).not.toHaveBeenCalled();
    }
  );

  it("returns a prompt-needed state when the stored choice cannot be read", async () => {
    const { runtime, ipcMain } = setup({ remote: true });
    init(runtime, ipcMain);
    vi.mocked(loadConsentState).mockImplementation(() => {
      throw new Error("database closed");
    });

    const result = await invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "denied"
    );

    expect(result).toEqual({ state: { needsPrompt: true }, saved: false });
  });

  it("applies denied even when saving the choice throws", async () => {
    const { runtime, ipcMain, log } = setup({ remote: true });
    init(runtime, ipcMain);
    await invoke(ipcMain, ipcEvent.OBSERVABILITY_CONSENT_SET, "granted");
    const before = runCommand(runtime, "before");
    vi.mocked(fake.provider.setEnabled).mockClear();
    vi.mocked(saveConsentChoice).mockImplementation(() => {
      throw new Error("disk full");
    });

    invoke(ipcMain, ipcEvent.OBSERVABILITY_CONSENT_SET, "denied");
    runCommand(runtime, "after");

    expect(fake.provider.setEnabled).toHaveBeenCalledWith(false);
    expect(providerRecordIds()).toEqual([before]);
    expect(log.warn).toHaveBeenCalled();
  });

  it("does not apply granted when saving the choice throws", async () => {
    const { runtime, ipcMain } = setup({ remote: true });
    init(runtime, ipcMain);
    vi.mocked(fake.provider.setEnabled).mockClear();
    vi.mocked(saveConsentChoice).mockImplementation(() => {
      throw new Error("disk full");
    });

    const result = await invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "granted"
    );
    runCommand(runtime, "cmd");

    expect(result).toMatchObject({ saved: false });
    expect(fake.provider.setEnabled).not.toHaveBeenCalledWith(true);
    expect(fake.provider.record).not.toHaveBeenCalled();
  });
});

describe("grant confirmation", () => {
  it("keeps sharing off and stores denied when the user declines", async () => {
    const { runtime, ipcMain, confirmGrant } = setup({
      remote: true,
      confirmGrant: async () => false,
    });
    init(runtime, ipcMain);
    vi.mocked(fake.provider.setEnabled).mockClear();
    const stored = consent("denied", false);
    vi.mocked(loadConsentState).mockReturnValue(stored);

    const result = await invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "granted"
    );
    runCommand(runtime, "cmd");

    expect(confirmGrant).toHaveBeenCalledTimes(1);
    expect(saveConsentChoice).not.toHaveBeenCalledWith("granted");
    expect(saveConsentChoice).toHaveBeenCalledExactlyOnceWith("denied");
    expect(fake.provider.setEnabled).not.toHaveBeenCalledWith(true);
    expect(fake.provider.record).not.toHaveBeenCalled();
    expect(result).toEqual({ state: stored, saved: true, declined: true });
  });

  it("reports saved: false on a decline whose denied cannot be stored", async () => {
    const { runtime, ipcMain } = setup({
      remote: true,
      confirmGrant: async () => false,
    });
    init(runtime, ipcMain);
    vi.mocked(saveConsentChoice).mockImplementation(() => {
      throw new Error("disk full");
    });

    const result = await invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "granted"
    );

    expect(result).toMatchObject({ saved: false, declined: true });
  });

  it("grants once the user confirms", async () => {
    const { runtime, ipcMain, confirmGrant } = setup({ remote: true });
    init(runtime, ipcMain);
    vi.mocked(fake.provider.setEnabled).mockClear();
    const stored = consent("granted", false);
    vi.mocked(loadConsentState).mockReturnValue(stored);

    const result = await invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "granted"
    );
    const cmd = runCommand(runtime, "cmd");

    expect(confirmGrant).toHaveBeenCalledTimes(1);
    expect(saveConsentChoice).toHaveBeenCalledExactlyOnceWith("granted");
    expect(fake.provider.setEnabled).toHaveBeenCalledWith(true);
    expect(providerRecordIds()).toEqual([cmd]);
    expect(result).toEqual({ state: stored, saved: true });
  });

  it("does not save or enable anything until the dialog is answered", async () => {
    let answer!: (granted: boolean) => void;
    const { runtime, ipcMain } = setup({
      remote: true,
      confirmGrant: () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    });
    init(runtime, ipcMain);
    vi.mocked(fake.provider.setEnabled).mockClear();

    const pending = invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "granted"
    );
    await Promise.resolve();

    expect(saveConsentChoice).not.toHaveBeenCalled();
    expect(fake.provider.setEnabled).not.toHaveBeenCalled();
    answer(true);
    await pending;
    expect(fake.provider.setEnabled).toHaveBeenCalledWith(true);
  });

  it("keeps sharing on without asking again when consent is already granted", async () => {
    const stored = consent("granted", false);
    vi.mocked(loadConsentState).mockReturnValue(stored);
    const { runtime, ipcMain, confirmGrant } = setup({
      remote: true,
      confirmGrant: async () => false,
    });
    init(runtime, ipcMain);
    vi.mocked(fake.provider.setEnabled).mockClear();

    const result = await invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "granted"
    );
    const cmd = runCommand(runtime, "cmd");

    expect(confirmGrant).not.toHaveBeenCalled();
    expect(saveConsentChoice).not.toHaveBeenCalled();
    expect(fake.provider.setEnabled).not.toHaveBeenCalled();
    expect(providerRecordIds()).toEqual([cmd]);
    expect(result).toEqual({ state: stored, saved: true });
  });

  it("still asks when the stored grant is for an older data list", async () => {
    vi.mocked(loadConsentState).mockReturnValue(consent("granted", true));
    const { runtime, ipcMain, confirmGrant } = setup({ remote: true });
    init(runtime, ipcMain);

    await invoke(ipcMain, ipcEvent.OBSERVABILITY_CONSENT_SET, "granted");

    expect(confirmGrant).toHaveBeenCalledTimes(1);
  });

  it("never asks for confirmation to deny", () => {
    const { runtime, ipcMain, confirmGrant } = setup({ remote: true });
    init(runtime, ipcMain);

    invoke(ipcMain, ipcEvent.OBSERVABILITY_CONSENT_SET, "denied");

    expect(confirmGrant).not.toHaveBeenCalled();
    expect(saveConsentChoice).toHaveBeenCalledExactlyOnceWith("denied");
  });

  it("leaves sharing off when saving a confirmed grant fails", async () => {
    const { runtime, ipcMain } = setup({ remote: true });
    init(runtime, ipcMain);
    vi.mocked(fake.provider.setEnabled).mockClear();
    vi.mocked(saveConsentChoice).mockImplementation(() => {
      throw new Error("disk full");
    });

    const result = await invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "granted"
    );
    runCommand(runtime, "cmd");

    expect(result).toMatchObject({ saved: false });
    expect(fake.provider.setEnabled).not.toHaveBeenCalledWith(true);
    expect(fake.provider.record).not.toHaveBeenCalled();
  });

  it("treats a throwing confirmation as a decline", async () => {
    const { runtime, ipcMain } = setup({
      remote: true,
      confirmGrant: async () => {
        throw new Error("no window");
      },
    });
    init(runtime, ipcMain);

    const result = await invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "granted"
    );

    expect(result).toMatchObject({ saved: true, declined: true });
    expect(saveConsentChoice).toHaveBeenCalledExactlyOnceWith("denied");
    expect(fake.provider.setEnabled).not.toHaveBeenCalledWith(true);
  });

  it("does not grant when IPC is torn down while the dialog is open", async () => {
    let answer!: (granted: boolean) => void;
    const { runtime, ipcMain } = setup({
      remote: true,
      confirmGrant: () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    });
    init(runtime, ipcMain);
    vi.mocked(fake.provider.setEnabled).mockClear();

    const pending = invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "granted"
    );
    runtime.shutdownIPC();
    answer(true);

    expect(await pending).toEqual({
      state: { needsPrompt: true },
      saved: false,
    });
    expect(saveConsentChoice).not.toHaveBeenCalled();
    expect(fake.provider.setEnabled).not.toHaveBeenCalledWith(true);
  });
});

describe("deny supersedes a pending grant", () => {
  function pendingGrant() {
    let answer!: (granted: boolean) => void;
    const ctx = setup({
      remote: true,
      confirmGrant: () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    });
    init(ctx.runtime, ctx.ipcMain);
    vi.mocked(fake.provider.setEnabled).mockClear();
    const pending = invoke(
      ctx.ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "granted"
    );
    return { ...ctx, pending, answer: (granted: boolean) => answer(granted) };
  }

  it("keeps sharing off when the dialog is confirmed after a deny", async () => {
    const { runtime, ipcMain, pending, answer } = pendingGrant();
    const stored = consent("denied", false);
    vi.mocked(loadConsentState).mockReturnValue(stored);

    const denied = invoke(
      ipcMain,
      ipcEvent.OBSERVABILITY_CONSENT_SET,
      "denied"
    );

    expect(denied).not.toBeInstanceOf(Promise);
    expect(denied).toEqual({ state: stored, saved: true });
    expect(fake.provider.setEnabled).toHaveBeenCalledExactlyOnceWith(false);

    answer(true);
    const result = await pending;
    runCommand(runtime, "after");

    expect(result).toEqual({ state: stored, saved: false, declined: true });
    expect(saveConsentChoice).not.toHaveBeenCalledWith("granted");
    expect(saveConsentChoice).toHaveBeenCalledExactlyOnceWith("denied");
    expect(fake.provider.setEnabled).not.toHaveBeenCalledWith(true);
    expect(fake.provider.record).not.toHaveBeenCalled();
  });

  it("returns declined when the dialog is declined", async () => {
    const { pending, answer } = pendingGrant();

    answer(false);

    expect(await pending).toMatchObject({ declined: true });
    expect(saveConsentChoice).not.toHaveBeenCalledWith("granted");
    expect(fake.provider.setEnabled).not.toHaveBeenCalledWith(true);
  });
});

describe("shutdownIPC", () => {
  it("removes the handlers and the record listener before shutdown", () => {
    const { runtime, ipcMain } = setup();
    init(runtime, ipcMain);

    runtime.shutdownIPC();

    expect(ipcMain.handlers).toEqual({});
    expect(ipcMain.listeners).toEqual({});
    expect(fake.provider.shutdown).not.toHaveBeenCalled();
  });

  it("is idempotent, including with a later shutdown", async () => {
    const { runtime, ipcMain } = setup();
    init(runtime, ipcMain);

    runtime.shutdownIPC();
    runtime.shutdownIPC();
    await runtime.shutdown(0);

    expect(ipcMain.removeHandler).toHaveBeenCalledTimes(3);
    expect(ipcMain.removeListener).toHaveBeenCalledTimes(1);
  });

  it("does nothing before initIPC", () => {
    const { runtime } = setup();

    expect(() => runtime.shutdownIPC()).not.toThrow();
  });
});

describe("journal file", () => {
  it("writes to a journal named after this process", async () => {
    const { runtime, ipcMain } = setup();
    init(runtime, ipcMain);
    runCommand(runtime, "cmd");

    await runtime.shutdown(0);

    expect(existsSync(join(logsDir, `diagnostics-${process.pid}.jsonl`))).toBe(
      true
    );
    expect(existsSync(join(logsDir, "diagnostics.jsonl"))).toBe(false);
  });

  it("prunes other instances' journals at creation", () => {
    for (let pid = 1; pid <= 7; pid++) {
      const file = join(logsDir, `diagnostics-${pid}.jsonl`);
      writeFileSync(file, "{}\n");
      const at = new Date(Date.UTC(2026, 0, 1) - pid * 1000);
      utimesSync(file, at, at);
    }

    setup();

    expect(existsSync(join(logsDir, "diagnostics-5.jsonl"))).toBe(true);
    expect(existsSync(join(logsDir, "diagnostics-6.jsonl"))).toBe(false);
    expect(existsSync(join(logsDir, "diagnostics-7.jsonl"))).toBe(false);
  });
});

describe("shutdown", () => {
  it("journals a command that ended but was still waiting for handled, once", async () => {
    vi.mocked(loadConsentState).mockReturnValue(consent("granted", false));
    const { runtime, ipcMain } = setup({ remote: true });
    init(runtime, ipcMain);
    const now = performance.timeOrigin + performance.now();
    const recordId = runtime.timeline.start("quit", {
      command: "revisionSync",
      lane: "shared-worker",
      correlationId: "corr-quit",
      receivedAt: now,
    });
    runtime.timeline.end("quit", { status: 0, cancelled: false });
    let shutdownSawRecord = false;
    vi.mocked(fake.provider.shutdown).mockImplementation(async () => {
      shutdownSawRecord = providerRecordIds().includes(recordId);
    });

    await runtime.shutdown(100);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(journalCommandIds()).toEqual([recordId]);
    expect(shutdownSawRecord).toBe(true);
  });
});

describe("consent at startup", () => {
  it("forwards records when the stored choice is granted and current", async () => {
    vi.mocked(loadConsentState).mockReturnValue(consent("granted", false));
    const { runtime, ipcMain } = setup({ remote: true });
    init(runtime, ipcMain);

    const cmd = runCommand(runtime, "cmd");

    expect(fake.provider.setEnabled).toHaveBeenCalledWith(true);
    expect(providerRecordIds()).toEqual([cmd]);
    await runtime.shutdown(100);
    expect(journalCommandIds()).toEqual([cmd]);
  });

  it.each([
    ["granted but stale", consent("granted", true)],
    ["denied", consent("denied", false)],
    ["never asked", consent(undefined, true)],
  ])(
    "keeps records local when the stored choice is %s",
    async (_label, state) => {
      vi.mocked(loadConsentState).mockReturnValue(state);
      const { runtime, ipcMain } = setup({ remote: true });
      init(runtime, ipcMain);

      const cmd = runCommand(runtime, "cmd");

      expect(fake.provider.setEnabled).toHaveBeenCalledWith(false);
      expect(fake.provider.record).not.toHaveBeenCalled();
      await runtime.shutdown(100);
      expect(journalCommandIds()).toEqual([cmd]);
    }
  );

  it("keeps records local when the stored choice cannot be read", async () => {
    vi.mocked(loadConsentState).mockImplementation(() => {
      throw new Error("database closed");
    });
    const { runtime, ipcMain } = setup({ remote: true });
    init(runtime, ipcMain);

    const cmd = runCommand(runtime, "cmd");

    expect(fake.provider.record).not.toHaveBeenCalled();
    await runtime.shutdown(100);
    expect(journalCommandIds()).toEqual([cmd]);
  });

  it("keeps records local before initIPC reads the stored choice", async () => {
    vi.mocked(loadConsentState).mockReturnValue(consent("granted", false));
    const { runtime } = setup({ remote: true });

    const cmd = runCommand(runtime, "cmd");

    expect(loadConsentState).not.toHaveBeenCalled();
    expect(fake.provider.record).not.toHaveBeenCalled();
    await runtime.shutdown(100);
    expect(journalCommandIds()).toEqual([cmd]);
  });
});

describe("shutdown", () => {
  it("resolves when provider.shutdown rejects", async () => {
    const { runtime, ipcMain } = setup();
    init(runtime, ipcMain);
    vi.mocked(fake.provider.shutdown).mockRejectedValue(new Error("boom"));

    await expect(runtime.shutdown(1_000)).resolves.toBeUndefined();
    expect(fake.provider.shutdown).toHaveBeenCalledWith(1_000);
  });

  it("resolves at the deadline when provider.shutdown never settles", async () => {
    vi.useFakeTimers();
    const { runtime, ipcMain } = setup();
    init(runtime, ipcMain);
    vi.mocked(fake.provider.shutdown).mockReturnValue(new Promise(() => {}));
    let settled = false;

    const done = runtime.shutdown(1_000).then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await done;

    expect(settled).toBe(true);
  });

  it("removes the IPC handlers and the record listener", async () => {
    const { runtime, ipcMain } = setup();
    init(runtime, ipcMain);
    expect(Object.keys(ipcMain.handlers).sort()).toEqual(
      [
        ipcEvent.OBSERVABILITY_CAPABILITIES,
        ipcEvent.OBSERVABILITY_CONSENT_GET,
        ipcEvent.OBSERVABILITY_CONSENT_SET,
      ].sort()
    );
    expect(ipcMain.listeners[ipcEvent.OBSERVABILITY_RECORD]).toBeDefined();

    await runtime.shutdown(100);

    expect(ipcMain.handlers).toEqual({});
    expect(ipcMain.listeners).toEqual({});
  });

  it("flushes the journal before resolving, without waiting on its timer", async () => {
    vi.useFakeTimers();
    const { runtime, ipcMain } = setup();
    init(runtime, ipcMain);
    const cmd = runCommand(runtime, "cmd");
    expect(journalCommandIds()).toEqual([]);

    const done = runtime.shutdown(100);
    await vi.advanceTimersByTimeAsync(100);
    await done;

    expect(journalCommandIds()).toEqual([cmd]);
  });
});
