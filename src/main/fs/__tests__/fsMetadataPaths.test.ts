// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import os from "os";
import path from "path";

import { ipcEvent } from "@shared/ipcEvents";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { initFsIPC, shutdownFsIPC } from "../fs";

const { downloadAsset, userData } = vi.hoisted(() => ({
  downloadAsset: vi.fn(),
  userData: { path: "" },
}));

// A real userData lets initFsIPC create the conflict backup folder, so the
// copy handler reaches its metadata check.
vi.mock("electron", () => ({
  app: { getPath: () => userData.path },
}));

vi.mock("../downloadAsset", () => ({ downloadAsset }));
vi.mock("../watchRepo", () => ({
  watchRepo: () => ({ close: vi.fn(), setExcludedPaths: vi.fn() }),
}));
vi.mock("../uasset/uassetPreview", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  shutdownUassetPreviewWorker: vi.fn(),
}));
vi.mock("electron-log", () => ({
  default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>;

const repo = mkdtempSync(path.join(os.tmpdir(), "fs-metadata-"));
userData.path = mkdtempSync(path.join(os.tmpdir(), "fs-metadata-userdata-"));
mkdirSync(path.join(repo, ".lore"));
writeFileSync(path.join(repo, ".lore", "config"), "secret");
mkdirSync(path.join(repo, ".git"));
writeFileSync(path.join(repo, "readme.md"), "hello");

const handlers: Record<string, Handler> = {};
const ipcMain = {
  handle: (channel: string, handler: Handler) => {
    handlers[channel] = handler;
  },
  removeHandler: (channel: string) => {
    delete handlers[channel];
  },
};

beforeAll(() => {
  initFsIPC(ipcMain as unknown as Electron.IpcMain, repo, () => []);
});
afterAll(() => {
  shutdownFsIPC();
  rmSync(repo, { recursive: true, force: true });
  rmSync(userData.path, { recursive: true, force: true });
});

const call = (channel: ipcEvent, ...args: unknown[]) =>
  handlers[channel]({}, ...args);

// ref 26435: Lore commands refused metadata paths; these handlers did not.
describe("generic file IPC and repository metadata", () => {
  it("still reads ordinary repository files", async () => {
    const result = (await call(ipcEvent.LOAD_REPOSITORY_FILE, "readme.md")) as {
      byteLength: number;
    };
    expect(result.byteLength).toBe(5);
  });

  it.each([".lore/config", ".LORE/config", ".git/config"])(
    "reads nothing from %s",
    async (relative) => {
      expect(await call(ipcEvent.LOAD_REPOSITORY_FILE, relative)).toEqual({
        content: "",
        byteLength: 0,
        isBinary: false,
      });
    }
  );

  it("refuses to write into metadata", async () => {
    await expect(
      call(ipcEvent.SAVE_REPOSITORY_FILE, ".lore/config", "pwned")
    ).rejects.toThrow("repository metadata");
    expect(readFileSync(path.join(repo, ".lore", "config"), "utf8")).toBe(
      "secret"
    );
  });

  it("refuses to list a metadata folder", async () => {
    await expect(call(ipcEvent.GET_REPOSITORY_FS, 1, ".lore")).rejects.toThrow(
      "repository metadata"
    );
  });

  it("refuses to export metadata", async () => {
    await expect(
      call(ipcEvent.DOWNLOAD_REPOSITORY_ASSET, ".git")
    ).rejects.toThrow("repository metadata");
    expect(downloadAsset).not.toHaveBeenCalled();
  });

  it("refuses to copy metadata into the conflict backup folder", async () => {
    await expect(
      call(ipcEvent.COPY_REPO_FILE_TO_TEMP, ".lore/config")
    ).rejects.toThrow("repository metadata");
  });

  it("refuses to add metadata to the ignore file", async () => {
    await expect(
      call(ipcEvent.ADD_REPOSITORY_TO_IGNORE, ".lore", true)
    ).rejects.toThrow("repository metadata");
  });
});
