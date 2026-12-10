// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync } from "fs";

import { lore } from "@lore-vcs/sdk";
import { LoreEventTag, LoreLogLevel } from "@lore-vcs/sdk/types/enums";
import { ipcEvent } from "@shared/ipcEvents";
import { stripLocationSuffix, stripVariantSuffix } from "@shared/loreErrors";
import { BrowserWindow, dialog } from "electron";
import log from "electron-log";

import { loadAppSettings, saveAppSettings } from "./database/database";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type {
  PerformanceSettings,
  PerformanceSettingsResult,
  PerformanceSettingsUpdate,
  PerformanceSharedStorePickResult,
} from "@shared/performanceSettings";

export interface PerformanceLoreSdk {
  sharedStoreInfo(
    globals: object,
    args: object
  ): { asyncIter(): AsyncIterable<LoreEvent> };
  sharedStoreSetUseAutomatically(
    globals: object,
    args: { enabled: boolean }
  ): { asyncIter(): AsyncIterable<LoreEvent> };
  serviceStatus(
    globals: object,
    args: object
  ): { asyncIter(): AsyncIterable<LoreEvent> };
  serviceSetUseAutomatically(
    globals: object,
    args: { enabled: boolean }
  ): { asyncIter(): AsyncIterable<LoreEvent> };
  serviceStart(
    globals: object,
    args: object
  ): { asyncIter(): AsyncIterable<LoreEvent> };
  serviceStop(
    globals: object,
    args: object
  ): { asyncIter(): AsyncIterable<LoreEvent> };
}

interface PerformanceSettingsDeps {
  sdk?: PerformanceLoreSdk;
  loadSettings?: typeof loadAppSettings;
  saveSettings?: typeof saveAppSettings;
  showOpenDialog?: (
    window: Electron.BrowserWindow | null,
    options: Electron.OpenDialogOptions
  ) => Promise<Electron.OpenDialogReturnValue>;
  showMessageBox?: (
    window: Electron.BrowserWindow | null,
    options: Electron.MessageBoxOptions
  ) => Promise<{ response: number }>;
  now?: () => number;
  pathExists?: (targetPath: string) => boolean;
}

const CONFIRM_DECLINE_COOLDOWN_MS = 30_000;

function describePerformanceChange(update: PerformanceSettingsUpdate): string {
  const parts: string[] = [];
  if (update.useBackgroundService !== undefined) {
    parts.push(
      update.useBackgroundService
        ? "enable and start the Lore background service"
        : "disable and stop the Lore background service"
    );
  }
  if (update.useSharedStore !== undefined) {
    parts.push(
      update.useSharedStore
        ? "use a shared store for new clones"
        : "stop using a shared store for new clones"
    );
  }
  if (update.clearSharedStorePath) {
    parts.push("reset the shared store folder to the system default");
  }
  return parts.join(", and ");
}

interface ClonePerformanceOverrides {
  sharedStorePath?: string;
}

async function runSdkCall(
  iterable: AsyncIterable<LoreEvent>,
  onEvent?: (event: LoreEvent) => void
): Promise<{ status: number; errorMessage?: string }> {
  let status = 1;
  let errorMessage: string | undefined;
  for await (const event of iterable) {
    onEvent?.(event);
    if (event.tag === LoreEventTag.COMPLETE) {
      status = event.data.status;
    } else if (
      event.tag === LoreEventTag.LOG &&
      event.data.level === LoreLogLevel.ERROR
    ) {
      errorMessage = stripLocationSuffix(
        stripVariantSuffix(event.data.message)
      );
    }
  }
  return { status, errorMessage };
}

export async function getClonePerformanceOverrides(
  loadSettings: typeof loadAppSettings = loadAppSettings,
  sdk: Pick<PerformanceLoreSdk, "sharedStoreInfo"> = lore
): Promise<ClonePerformanceOverrides> {
  let stored;
  try {
    stored = loadSettings();
  } catch (error) {
    log.warn("Could not read performance settings for clone:", error);
    return {};
  }

  const customPath =
    typeof stored.performanceSharedStorePath === "string"
      ? stored.performanceSharedStorePath.trim()
      : "";
  if (!customPath) return {};

  let useAutomatically = false;
  try {
    const res = await runSdkCall(
      sdk.sharedStoreInfo({}, {}).asyncIter(),
      (event) => {
        if (event.tag === LoreEventTag.SHARED_STORE_INFO) {
          useAutomatically = Boolean(event.data.useAutomatically);
        }
      }
    );
    if (res.status !== 0) {
      log.warn(
        "sharedStoreInfo returned non-zero status for clone:",
        res.status,
        res.errorMessage
      );
      return {};
    }
  } catch (error) {
    log.warn("Could not read shared store info for clone:", error);
    return {};
  }

  return useAutomatically ? { sharedStorePath: customPath } : {};
}

function parseUpdate(raw: unknown): PerformanceSettingsUpdate | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const update: PerformanceSettingsUpdate = {};
  if (typeof obj.useSharedStore === "boolean") {
    update.useSharedStore = obj.useSharedStore;
  }
  if (typeof obj.useBackgroundService === "boolean") {
    update.useBackgroundService = obj.useBackgroundService;
  }
  if (obj.clearSharedStorePath === true) {
    update.clearSharedStorePath = true;
  }
  return update;
}

export function createPerformanceSettingsController(
  deps: PerformanceSettingsDeps = {}
) {
  const sdk: PerformanceLoreSdk = deps.sdk ?? lore;
  const loadSettings = deps.loadSettings ?? loadAppSettings;
  const saveSettings = deps.saveSettings ?? saveAppSettings;
  const pathExists = deps.pathExists ?? existsSync;
  const showOpenDialog =
    deps.showOpenDialog ??
    ((window, options) =>
      window
        ? dialog.showOpenDialog(window, options)
        : dialog.showOpenDialog(options));
  const showMessageBox =
    deps.showMessageBox ??
    ((window, options) =>
      window
        ? dialog.showMessageBox(window, options)
        : dialog.showMessageBox(options));
  const now = deps.now ?? Date.now;

  let pickDialogOpen = false;
  let updateInProgress = false;
  let confirmDeclinedAt = -Infinity;

  const confirmUpdate = async (
    window: Electron.BrowserWindow | null,
    update: PerformanceSettingsUpdate
  ): Promise<boolean> => {
    if (now() - confirmDeclinedAt < CONFIRM_DECLINE_COOLDOWN_MS) return false;
    try {
      const { response } = await showMessageBox(window, {
        type: "question",
        buttons: ["Apply change", "Cancel"],
        defaultId: 1,
        cancelId: 1,
        title: "Lore Desktop",
        message: "Update Lore performance settings?",
        detail: `Lore Desktop will ${describePerformanceChange(update)}.`,
      });
      const approved = response === 0;
      if (!approved) confirmDeclinedAt = now();
      return approved;
    } catch {
      confirmDeclinedAt = now();
      return false;
    }
  };

  const readState = async (): Promise<PerformanceSettings> => {
    const stored = loadSettings();
    let sharedStoreAuto = false;
    let serviceRunning = false;
    let serviceBinaryPath = "";

    try {
      const sharedRes = await runSdkCall(
        sdk.sharedStoreInfo({}, {}).asyncIter(),
        (event) => {
          if (event.tag === LoreEventTag.SHARED_STORE_INFO) {
            sharedStoreAuto = Boolean(event.data.useAutomatically);
          }
        }
      );
      if (sharedRes.status !== 0) {
        log.warn(
          "sharedStoreInfo returned non-zero status:",
          sharedRes.status,
          sharedRes.errorMessage
        );
      }
    } catch (error) {
      log.warn("Could not read shared store info:", error);
    }

    try {
      const serviceRes = await runSdkCall(
        sdk.serviceStatus({}, {}).asyncIter(),
        (event) => {
          if (event.tag === LoreEventTag.SERVICE_STATUS) {
            serviceRunning = Boolean(event.data.running);
            serviceBinaryPath = event.data.binaryPath || "";
          }
        }
      );
      if (serviceRes.status !== 0) {
        log.warn(
          "serviceStatus returned non-zero status:",
          serviceRes.status,
          serviceRes.errorMessage
        );
      }
    } catch (error) {
      log.warn("Could not read Lore service status:", error);
    }

    const useBackgroundService =
      typeof stored.performanceUseBackgroundService === "boolean"
        ? stored.performanceUseBackgroundService
        : serviceRunning;

    return {
      useSharedStore: sharedStoreAuto,
      sharedStorePath:
        typeof stored.performanceSharedStorePath === "string"
          ? stored.performanceSharedStorePath
          : "",
      useBackgroundService,
      serviceRunning,
      serviceBinaryPath,
    };
  };

  const applyUpdate = async (
    raw: unknown,
    window: Electron.BrowserWindow | null = null
  ): Promise<PerformanceSettingsResult> => {
    const update = parseUpdate(raw);
    if (
      !update ||
      (update.useSharedStore === undefined &&
        update.useBackgroundService === undefined &&
        !update.clearSharedStorePath)
    ) {
      return {
        settings: await readState(),
        saved: false,
        error: "Invalid performance settings update",
      };
    }

    if (updateInProgress) {
      return {
        settings: await readState(),
        saved: false,
      };
    }

    updateInProgress = true;
    try {
      // Plugins share window.api, so mutating machine-wide Lore service or
      // shared-store defaults requires an explicit user answer in main's dialog.
      if (!(await confirmUpdate(window, update))) {
        return {
          settings: await readState(),
          saved: false,
        };
      }

      const errors: string[] = [];

      if (update.useSharedStore !== undefined) {
        try {
          const res = await runSdkCall(
            sdk
              .sharedStoreSetUseAutomatically(
                {},
                { enabled: update.useSharedStore }
              )
              .asyncIter()
          );
          if (res.status !== 0) {
            errors.push(
              res.errorMessage ||
                `Could not update shared store setting (status ${res.status})`
            );
          }
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
        }
      }

      if (update.clearSharedStorePath) {
        try {
          saveSettings({ performanceSharedStorePath: "" });
        } catch (error) {
          errors.push(error instanceof Error ? error.message : String(error));
        }
      }

      if (update.useBackgroundService !== undefined) {
        let wasRunning: boolean | undefined;
        let statusError: string | undefined;
        try {
          const statusRes = await runSdkCall(
            sdk.serviceStatus({}, {}).asyncIter(),
            (event) => {
              if (event.tag === LoreEventTag.SERVICE_STATUS) {
                wasRunning = Boolean(event.data.running);
              }
            }
          );
          if (statusRes.status !== 0 || wasRunning === undefined) {
            statusError =
              statusRes.errorMessage ||
              `Could not read Lore background service status (status ${statusRes.status})`;
          }
        } catch (error) {
          statusError = error instanceof Error ? error.message : String(error);
        }

        if (statusError || wasRunning === undefined) {
          errors.push(
            statusError || "Could not read Lore background service status"
          );
        } else {
          let priorSaved: boolean | undefined;
          let savedToDb = false;
          try {
            priorSaved = loadSettings().performanceUseBackgroundService;
            saveSettings({
              performanceUseBackgroundService: update.useBackgroundService,
            });
            savedToDb = true;
          } catch (error) {
            errors.push(error instanceof Error ? error.message : String(error));
          }

          if (savedToDb) {
            let applied = false;
            try {
              const lifecycleChanged =
                wasRunning !== update.useBackgroundService;
              const lifecycleRes = lifecycleChanged
                ? await runSdkCall(
                    (update.useBackgroundService
                      ? sdk.serviceStart({}, {})
                      : sdk.serviceStop({}, {})
                    ).asyncIter()
                  )
                : { status: 0 };
              if (lifecycleRes.status !== 0) {
                errors.push(
                  lifecycleRes.errorMessage ||
                    `Could not ${update.useBackgroundService ? "start" : "stop"} Lore background service (status ${lifecycleRes.status})`
                );
              } else {
                const toggleRes = await runSdkCall(
                  sdk
                    .serviceSetUseAutomatically(
                      {},
                      { enabled: update.useBackgroundService }
                    )
                    .asyncIter()
                );
                if (toggleRes.status !== 0) {
                  errors.push(
                    toggleRes.errorMessage ||
                      `Could not update background service setting (status ${toggleRes.status})`
                  );
                  if (lifecycleChanged) {
                    try {
                      const revertRes = await runSdkCall(
                        (wasRunning
                          ? sdk.serviceStart({}, {})
                          : sdk.serviceStop({}, {})
                        ).asyncIter()
                      );
                      if (revertRes.status !== 0) {
                        errors.push(
                          revertRes.errorMessage ||
                            `Could not restore Lore background service state (status ${revertRes.status})`
                        );
                      }
                    } catch (revertError) {
                      errors.push(
                        revertError instanceof Error
                          ? revertError.message
                          : String(revertError)
                      );
                    }
                  }
                } else {
                  applied = true;
                }
              }
            } catch (error) {
              errors.push(
                error instanceof Error ? error.message : String(error)
              );
            }

            if (!applied) {
              try {
                saveSettings({ performanceUseBackgroundService: priorSaved });
              } catch (revertDbError) {
                errors.push(
                  revertDbError instanceof Error
                    ? revertDbError.message
                    : String(revertDbError)
                );
              }
            }
          }
        }
      }

      const settings = await readState();
      return {
        settings,
        saved: errors.length === 0,
        ...(errors.length > 0 ? { error: errors.join("; ") } : {}),
      };
    } finally {
      updateInProgress = false;
    }
  };

  const pickSharedStorePath = async (
    window: Electron.BrowserWindow | null
  ): Promise<PerformanceSharedStorePickResult> => {
    if (pickDialogOpen) {
      return { canceled: true };
    }
    pickDialogOpen = true;
    try {
      const current = loadSettings().performanceSharedStorePath;
      const picked = await showOpenDialog(window, {
        title: "Choose Shared Store Folder",
        buttonLabel: "Choose",
        properties: ["openDirectory", "createDirectory"],
        ...(typeof current === "string" && current && pathExists(current)
          ? { defaultPath: current }
          : {}),
      });
      if (picked.canceled || picked.filePaths.length === 0) {
        return { canceled: true };
      }
      saveSettings({ performanceSharedStorePath: picked.filePaths[0] });
      return {
        canceled: false,
        settings: await readState(),
      };
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      pickDialogOpen = false;
    }
  };

  return { readState, applyUpdate, pickSharedStorePath };
}

export function initPerformanceSettingsIPC(
  ipcMain: Electron.IpcMain,
  deps: PerformanceSettingsDeps = {}
) {
  const controller = createPerformanceSettingsController(deps);

  ipcMain.handle(ipcEvent.PERFORMANCE_SETTINGS_GET, () =>
    controller.readState()
  );
  ipcMain.handle(ipcEvent.PERFORMANCE_SETTINGS_SET, (event, update: unknown) =>
    controller.applyUpdate(update, BrowserWindow.fromWebContents(event.sender))
  );
  ipcMain.handle(
    ipcEvent.PERFORMANCE_SETTINGS_PICK_SHARED_STORE_PATH,
    (event) =>
      controller.pickSharedStorePath(
        BrowserWindow.fromWebContents(event.sender)
      )
  );
}
