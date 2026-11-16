// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdtempSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockedFunction,
} from "vitest";

import type { OpenFileOptions } from "../../../../shared/fs";

const fakeWindow = { id: 1 };
let windowForSender: unknown = fakeWindow;

vi.mock("electron", () => ({
  BrowserWindow: {
    fromWebContents: () => windowForSender,
  },
  dialog: {
    showOpenDialog: vi.fn(),
  },
}));

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

const { handleOpenFile } = await import("../openFileDialog");
const { pickedPaths } = await import("../pickedPaths");
const { dialog } = await import("electron");

const showOpenDialog = dialog.showOpenDialog as unknown as MockedFunction<
  (...args: unknown[]) => Promise<{ canceled: boolean; filePaths: string[] }>
>;

// handleOpenFile only reads event.sender, which the BrowserWindow mock ignores.
const event = { sender: {} } as unknown as Parameters<typeof handleOpenFile>[0];

let workDir: string;

beforeEach(() => {
  workDir = mkdtempSync(path.join(os.tmpdir(), "lore-desktop-open-file-"));
  windowForSender = fakeWindow;
  showOpenDialog.mockReset();
});

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true });
});

describe("handleOpenFile", () => {
  it("returns the selected path", async () => {
    showOpenDialog.mockResolvedValue({
      canceled: false,
      filePaths: ["/tmp/plugin.zip"],
    });

    await expect(handleOpenFile(event)).resolves.toEqual({
      canceled: false,
      path: "/tmp/plugin.zip",
    });
    // The installer only accepts paths the picker handed out.
    expect(pickedPaths.has("/tmp/plugin.zip")).toBe(true);
  });

  it("does not record anything when the picker is cancelled", async () => {
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });

    await handleOpenFile(event);

    expect(pickedPaths.has("")).toBe(false);
    expect(pickedPaths.has("/tmp/never-picked.zip")).toBe(false);
  });

  it("reports cancellation", async () => {
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });

    await expect(handleOpenFile(event)).resolves.toEqual({
      canceled: true,
      path: null,
    });
  });

  it("reports cancellation when the dialog returns no path", async () => {
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [] });

    await expect(handleOpenFile(event)).resolves.toEqual({
      canceled: true,
      path: null,
    });
  });

  it("cancels without prompting when the sender has no window", async () => {
    windowForSender = null;

    await expect(handleOpenFile(event)).resolves.toEqual({
      canceled: true,
      path: null,
    });
    expect(showOpenDialog).not.toHaveBeenCalled();
  });

  it("passes well-formed filters through and drops malformed ones", async () => {
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
    const filters = [{ name: "Zip archives", extensions: ["zip"] }];

    const malformed = {
      filters: [...filters, "not-a-filter", { name: "No extensions" }],
    } as unknown as OpenFileOptions;

    await handleOpenFile(event, malformed);

    expect(showOpenDialog).toHaveBeenCalledWith(
      fakeWindow,
      expect.objectContaining({
        title: "Open File",
        properties: ["openFile"],
        filters,
      })
    );
  });

  it("keeps an existing defaultPath and drops a stale one", async () => {
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
    const existing = path.join(workDir, "here.zip");
    writeFileSync(existing, "x");

    await handleOpenFile(event, { defaultPath: existing });
    expect(showOpenDialog).toHaveBeenCalledWith(
      fakeWindow,
      expect.objectContaining({ defaultPath: existing })
    );

    showOpenDialog.mockClear();
    await handleOpenFile(event, {
      defaultPath: path.join(workDir, "missing.zip"),
    });
    expect(showOpenDialog.mock.calls[0][1]).not.toHaveProperty("defaultPath");
  });
});
