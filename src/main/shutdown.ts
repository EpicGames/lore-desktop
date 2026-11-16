// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import log from "electron-log";

let isShuttingDown = false;

export const setupShutDown = (app: Electron.App, callback: () => void) => {
  const gracefulShutdown = async (event: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    try {
      await callback();
      log.info(`Graceful shutdown, reason: ${event}`);
    } catch (err) {
      log.error("Error during graceful shutdown:", err);
    } finally {
      app.quit();
    }
  };

  // Quit when all windows are closed, except on macOS. There, it's common
  // for applications and their menu bar to stay active until the user quits
  // explicitly with Cmd + Q.
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      void gracefulShutdown("window-all-closed");
    }
  });

  app.on("will-quit", () => {
    void gracefulShutdown("will-quit");
  });

  app.on("quit", (_event, exitCode) => {
    log.info(`Quitting, exit code: ${exitCode}`);
  });

  ["SIGINT", "SIGTERM", "SIGBREAK", "SIGHUP"].forEach((signal) => {
    try {
      process.on(signal, () => {
        void gracefulShutdown(signal);
      });
    } catch (_err) {
      // Some signals may not be available on all platforms
    }
  });
};
