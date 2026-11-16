// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

import { ipcEvent } from "@shared/ipcEvents";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { initDefaultRepositoryLocationIPC } from "./defaultRepositoryLocation";
import { claimParentCapability } from "./repositoryRegistry";

vi.mock("../database/database", () => ({
  addKnownRepository: vi.fn(),
  findKnownRepositoryPath: vi.fn(() => null),
  removeKnownRepository: vi.fn(),
}));
vi.mock("electron-log", () => ({
  default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const root = mkdtempSync(path.join(tmpdir(), "default-location-"));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

let home: string;
let handler: (event: unknown, ...rendererArgs: unknown[]) => string;

beforeEach(() => {
  home = mkdtempSync(path.join(root, "home-"));
  const ipcMain = { handle: vi.fn() };
  initDefaultRepositoryLocationIPC(
    ipcMain as unknown as Electron.IpcMain,
    () => home
  );
  expect(ipcMain.handle).toHaveBeenCalledWith(
    ipcEvent.APP_GET_HOME_DIR,
    expect.any(Function)
  );
  handler = ipcMain.handle.mock.calls[0][1];
});

describe("initDefaultRepositoryLocationIPC", () => {
  it("grants the default location before the renderer ever asks for it", () => {
    expect(claimParentCapability(path.join(home, "repositories", "game"))).toBe(
      true
    );
  });

  it("hands out and creates main's default location", () => {
    const location = handler({});

    expect(location).toBe(path.join(home, "repositories"));
    expect(existsSync(location)).toBe(true);
    expect(claimParentCapability(path.join(location, "game"))).toBe(true);
  });

  it("ignores any location the renderer sends", () => {
    const rendererChoice = mkdtempSync(path.join(root, "renderer-"));

    expect(handler({}, rendererChoice)).toBe(path.join(home, "repositories"));
    expect(claimParentCapability(path.join(rendererChoice, "game"))).toBe(
      false
    );
  });
});
