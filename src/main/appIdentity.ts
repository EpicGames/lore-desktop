// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, mkdirSync } from "fs";
import path from "path";

import { STABLE_USER_DATA_DIR } from "@shared/plugins/pluginsRoot";
import { app } from "electron";
import log from "electron-log";

export { STABLE_USER_DATA_DIR };

// Pin the userData directory to a stable, install-independent location. Must be
// called once, early in app startup, BEFORE setupDatabase() or any other
// app.getPath("userData") consumer.
export function applyAppIdentity(): void {
  const userDataPath = path.join(app.getPath("appData"), STABLE_USER_DATA_DIR);

  // Electron auto-creates the default userData dir, but a path set via
  // setPath() is not created for us — better-sqlite3 needs it to exist.
  if (!existsSync(userDataPath)) {
    mkdirSync(userDataPath, { recursive: true });
  }

  app.setPath("userData", userDataPath);
  log.info("Pinned userData path to:", userDataPath);
}
