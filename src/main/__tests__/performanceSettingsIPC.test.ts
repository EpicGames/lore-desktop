// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag, LoreLogLevel } from "@lore-vcs/sdk/types/enums";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createPerformanceSettingsController,
  getClonePerformanceOverrides,
  type PerformanceLoreSdk,
} from "../performanceSettingsIPC";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { AppSettings } from "@shared/appSettings";

vi.mock("electron", () => ({
  BrowserWindow: { fromWebContents: vi.fn(() => null) },
  dialog: { showOpenDialog: vi.fn() },
}));

vi.mock("electron-log", () => ({
  default: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const iter = (events: LoreEvent[]) => ({
  asyncIter: async function* () {
    for (const event of events) {
      yield event;
    }
  },
});

const complete = (status = 0): LoreEvent =>
  ({ tag: LoreEventTag.COMPLETE, data: { status } }) as unknown as LoreEvent;

const errorLog = (message: string): LoreEvent =>
  ({
    tag: LoreEventTag.LOG,
    data: { level: LoreLogLevel.ERROR, message },
  }) as unknown as LoreEvent;

describe("performanceSettingsIPC", () => {
  let stored: AppSettings;
  let sdk: PerformanceLoreSdk;
  let showOpenDialog: ReturnType<typeof vi.fn>;
  let showMessageBox: ReturnType<typeof vi.fn>;
  let clock: number;

  beforeEach(() => {
    stored = {};
    clock = 100_000;
    showOpenDialog = vi.fn();
    showMessageBox = vi.fn(async () => ({ response: 0 }));
    sdk = {
      sharedStoreInfo: vi.fn(() =>
        iter([
          {
            tag: LoreEventTag.SHARED_STORE_INFO,
            data: {
              useAutomatically: 0,
              remoteUrls: [],
              paths: [],
              exists: [],
            },
          } as unknown as LoreEvent,
          complete(0),
        ])
      ),
      sharedStoreSetUseAutomatically: vi.fn(() => iter([complete(0)])),
      serviceStatus: vi.fn(() =>
        iter([
          {
            tag: LoreEventTag.SERVICE_STATUS,
            data: { running: 0, binaryPath: "" },
          } as unknown as LoreEvent,
          complete(0),
        ])
      ),
      serviceSetUseAutomatically: vi.fn(() => iter([complete(0)])),
      serviceStart: vi.fn(() => iter([complete(0)])),
      serviceStop: vi.fn(() => iter([complete(0)])),
    };
  });

  const makeController = () =>
    createPerformanceSettingsController({
      sdk,
      loadSettings: () => ({ ...stored }),
      saveSettings: (patch) => {
        stored = { ...stored, ...patch };
      },
      showOpenDialog,
      showMessageBox,
      now: () => clock,
      pathExists: () => true,
    });

  it("reads current shared store and background service status from SDK and app settings", async () => {
    sdk.sharedStoreInfo = vi.fn(() =>
      iter([
        {
          tag: LoreEventTag.SHARED_STORE_INFO,
          data: { useAutomatically: 1, remoteUrls: [], paths: [], exists: [] },
        } as unknown as LoreEvent,
        complete(0),
      ])
    );
    sdk.serviceStatus = vi.fn(() =>
      iter([
        {
          tag: LoreEventTag.SERVICE_STATUS,
          data: { running: 1, binaryPath: "/usr/local/bin/lore" },
        } as unknown as LoreEvent,
        complete(0),
      ])
    );

    const state = await makeController().readState();

    expect(state).toEqual({
      useSharedStore: true,
      sharedStorePath: "",
      useBackgroundService: true,
      serviceRunning: true,
      serviceBinaryPath: "/usr/local/bin/lore",
    });
  });

  it("enables shared store via SDK and reads the updated value from SDK", async () => {
    let sharedAuto = 0;
    sdk.sharedStoreInfo = vi.fn(() =>
      iter([
        {
          tag: LoreEventTag.SHARED_STORE_INFO,
          data: {
            useAutomatically: sharedAuto,
            remoteUrls: [],
            paths: [],
            exists: [],
          },
        } as unknown as LoreEvent,
        complete(0),
      ])
    );
    sdk.sharedStoreSetUseAutomatically = vi.fn((_g, { enabled }) => {
      sharedAuto = enabled ? 1 : 0;
      return iter([complete(0)]);
    });
    const controller = makeController();

    const result = await controller.applyUpdate({ useSharedStore: true });

    expect(result.saved).toBe(true);
    expect(sdk.sharedStoreSetUseAutomatically).toHaveBeenCalledWith(
      {},
      { enabled: true }
    );
    expect(result.settings.useSharedStore).toBe(true);
  });

  it("enables and starts background service, and stops it when disabled", async () => {
    let running = 0;
    sdk.serviceStatus = vi.fn(() =>
      iter([
        {
          tag: LoreEventTag.SERVICE_STATUS,
          data: { running, binaryPath: "" },
        } as unknown as LoreEvent,
        complete(0),
      ])
    );
    sdk.serviceStart = vi.fn(() => {
      running = 1;
      return iter([complete(0)]);
    });
    sdk.serviceStop = vi.fn(() => {
      running = 0;
      return iter([complete(0)]);
    });
    const controller = makeController();

    const enabled = await controller.applyUpdate({
      useBackgroundService: true,
    });
    expect(enabled.saved).toBe(true);
    expect(sdk.serviceSetUseAutomatically).toHaveBeenCalledWith(
      {},
      { enabled: true }
    );
    expect(sdk.serviceStart).toHaveBeenCalledTimes(1);
    expect(stored.performanceUseBackgroundService).toBe(true);

    const disabled = await controller.applyUpdate({
      useBackgroundService: false,
    });
    expect(disabled.saved).toBe(true);
    expect(sdk.serviceSetUseAutomatically).toHaveBeenLastCalledWith(
      {},
      { enabled: false }
    );
    expect(sdk.serviceStop).toHaveBeenCalledTimes(1);
    expect(stored.performanceUseBackgroundService).toBe(false);
  });

  it("surfaces SDK errors without updating shared store state", async () => {
    sdk.sharedStoreSetUseAutomatically = vi.fn(() =>
      iter([errorLog("permission denied"), complete(1)])
    );

    const result = await makeController().applyUpdate({ useSharedStore: true });

    expect(result.saved).toBe(false);
    expect(result.error).toContain("permission denied");
    expect(result.settings.useSharedStore).toBe(false);
  });

  it("aborts background service update without calling SDK when app settings write fails", async () => {
    const controller = createPerformanceSettingsController({
      sdk,
      loadSettings: () => ({ ...stored }),
      saveSettings: () => {
        throw new Error("disk full");
      },
      showOpenDialog,
      showMessageBox,
      now: () => clock,
      pathExists: () => true,
    });

    const result = await controller.applyUpdate({
      useBackgroundService: true,
    });

    expect(result.saved).toBe(false);
    expect(result.error).toContain("disk full");
    expect(sdk.serviceStart).not.toHaveBeenCalled();
    expect(sdk.serviceSetUseAutomatically).not.toHaveBeenCalled();
  });

  it("rejects overlapping updates while an SDK update is in flight", async () => {
    let releaseStart!: () => void;
    const startGate = new Promise<void>((resolve) => {
      releaseStart = resolve;
    });
    sdk.serviceStart = vi.fn(() => ({
      asyncIter: async function* () {
        await startGate;
        yield complete(0);
      },
    }));

    const controller = makeController();
    const first = controller.applyUpdate({ useBackgroundService: true });
    await vi.waitFor(() => {
      expect(sdk.serviceStart).toHaveBeenCalledTimes(1);
    });

    const overlapping = await controller.applyUpdate({
      useBackgroundService: false,
    });
    expect(overlapping.saved).toBe(false);
    expect(showMessageBox).toHaveBeenCalledTimes(1);

    releaseStart();
    const finished = await first;
    expect(finished.saved).toBe(true);
    expect(stored.performanceUseBackgroundService).toBe(true);
  });

  it("leaves background service auto-use and saved settings untouched when start fails", async () => {
    sdk.serviceStart = vi.fn(() =>
      iter([errorLog("daemon binary missing"), complete(1)])
    );

    const result = await makeController().applyUpdate({
      useBackgroundService: true,
    });

    expect(result.saved).toBe(false);
    expect(result.error).toContain("daemon binary missing");
    expect(stored.performanceUseBackgroundService).toBeUndefined();
    expect(sdk.serviceSetUseAutomatically).not.toHaveBeenCalled();
  });

  it("stops the service again if it was started here and serviceSetUseAutomatically fails", async () => {
    sdk.serviceSetUseAutomatically = vi.fn(() =>
      iter([errorLog("config write failed"), complete(1)])
    );

    const result = await makeController().applyUpdate({
      useBackgroundService: true,
    });

    expect(result.saved).toBe(false);
    expect(result.error).toContain("config write failed");
    expect(sdk.serviceStart).toHaveBeenCalledTimes(1);
    expect(sdk.serviceStop).toHaveBeenCalledTimes(1);
    expect(stored.performanceUseBackgroundService).toBeUndefined();
  });

  it("aborts background service update without changing lifecycle when status check fails", async () => {
    sdk.serviceStatus = vi.fn(() =>
      iter([errorLog("service unreachable"), complete(1)])
    );

    const result = await makeController().applyUpdate({
      useBackgroundService: true,
    });

    expect(result.saved).toBe(false);
    expect(result.error).toContain("service unreachable");
    expect(sdk.serviceStart).not.toHaveBeenCalled();
    expect(sdk.serviceStop).not.toHaveBeenCalled();
    expect(sdk.serviceSetUseAutomatically).not.toHaveBeenCalled();
    expect(stored.performanceUseBackgroundService).toBeUndefined();
  });

  it("refuses updates when the user cancels main's confirmation dialog and enforces cooldown", async () => {
    showMessageBox.mockResolvedValue({ response: 1 });
    const controller = makeController();

    const first = await controller.applyUpdate({ useSharedStore: true });
    expect(first.saved).toBe(false);
    expect(first.error).toBeUndefined();
    expect(sdk.sharedStoreSetUseAutomatically).not.toHaveBeenCalled();

    const duringCooldown = await controller.applyUpdate({
      useBackgroundService: true,
    });
    expect(duringCooldown.saved).toBe(false);
    expect(showMessageBox).toHaveBeenCalledTimes(1);

    clock += 31_000;
    showMessageBox.mockResolvedValue({ response: 0 });
    const afterCooldown = await controller.applyUpdate({
      useSharedStore: true,
    });
    expect(afterCooldown.saved).toBe(true);
    expect(showMessageBox).toHaveBeenCalledTimes(2);
  });

  it("picks a shared store folder through main's dialog and resets it cleanly", async () => {
    showOpenDialog.mockResolvedValue({
      canceled: false,
      filePaths: ["/Volumes/FastSSD/lore-store"],
    });
    const controller = makeController();

    const picked = await controller.pickSharedStorePath(null);
    expect(picked.canceled).toBe(false);
    expect(picked.settings?.sharedStorePath).toBe(
      "/Volumes/FastSSD/lore-store"
    );
    expect(stored.performanceSharedStorePath).toBe(
      "/Volumes/FastSSD/lore-store"
    );

    const cleared = await controller.applyUpdate({
      clearSharedStorePath: true,
    });
    expect(cleared.saved).toBe(true);
    expect(cleared.settings.sharedStorePath).toBe("");
    expect(stored.performanceSharedStorePath).toBe("");
  });

  it("returns canceled when the folder picker is dismissed", async () => {
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });

    const picked = await makeController().pickSharedStorePath(null);

    expect(picked).toEqual({ canceled: true });
    expect(stored.performanceSharedStorePath).toBeUndefined();
  });

  it("builds clone overrides only when custom path is saved and SDK shared-store auto-use is on", async () => {
    await expect(
      getClonePerformanceOverrides(() => ({}), sdk)
    ).resolves.toEqual({});

    await expect(
      getClonePerformanceOverrides(
        () => ({ performanceSharedStorePath: "/Volumes/Store" }),
        sdk
      )
    ).resolves.toEqual({});

    sdk.sharedStoreInfo = vi.fn(() =>
      iter([
        {
          tag: LoreEventTag.SHARED_STORE_INFO,
          data: {
            useAutomatically: 1,
            remoteUrls: [],
            paths: [],
            exists: [],
          },
        } as unknown as LoreEvent,
        complete(0),
      ])
    );

    await expect(
      getClonePerformanceOverrides(
        () => ({ performanceSharedStorePath: "/Volumes/Store" }),
        sdk
      )
    ).resolves.toEqual({
      sharedStorePath: "/Volumes/Store",
    });

    sdk.sharedStoreInfo = vi.fn(() =>
      iter([
        {
          tag: LoreEventTag.SHARED_STORE_INFO,
          data: {
            useAutomatically: 1,
            remoteUrls: [],
            paths: [],
            exists: [],
          },
        } as unknown as LoreEvent,
        complete(1),
      ])
    );

    await expect(
      getClonePerformanceOverrides(
        () => ({ performanceSharedStorePath: "/Volumes/Store" }),
        sdk
      )
    ).resolves.toEqual({});
  });
});
