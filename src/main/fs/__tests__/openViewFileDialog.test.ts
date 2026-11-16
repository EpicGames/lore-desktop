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

const { handleOpenViewFile } = await import("../openViewFileDialog");
const { dialog } = await import("electron");

const showOpenDialog = dialog.showOpenDialog as unknown as MockedFunction<
  (...args: unknown[]) => Promise<{ canceled: boolean; filePaths: string[] }>
>;

const event = {
  sender: {},
} as unknown as Parameters<typeof handleOpenViewFile>[0];

let workDir: string;

beforeEach(() => {
  workDir = mkdtempSync(path.join(os.tmpdir(), "lore-desktop-open-view-"));
  windowForSender = fakeWindow;
  showOpenDialog.mockReset();
});

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true });
});

describe("handleOpenViewFile", () => {
  it("reads the picked file and returns both its raw content and split rules, never the path", async () => {
    const filePath = path.join(workDir, "frontend.view");
    writeFileSync(filePath, "frontend/*\nbackend/*\n");
    showOpenDialog.mockResolvedValue({
      canceled: false,
      filePaths: [filePath],
    });

    const result = await handleOpenViewFile(event);

    expect(result).toEqual({
      canceled: false,
      content: "frontend/*\nbackend/*\n",
      viewRules: ["frontend/*", "backend/*"],
    });
    expect(JSON.stringify(result)).not.toContain(workDir);
  });

  it("reports cancellation", async () => {
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });

    await expect(handleOpenViewFile(event)).resolves.toEqual({
      canceled: true,
      content: null,
    });
  });

  it("reports cancellation when the dialog returns no path", async () => {
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [] });

    await expect(handleOpenViewFile(event)).resolves.toEqual({
      canceled: true,
      content: null,
    });
  });

  it("reports cancellation when the sender has no window", async () => {
    windowForSender = null;

    await expect(handleOpenViewFile(event)).resolves.toEqual({
      canceled: true,
      content: null,
    });
    expect(showOpenDialog).not.toHaveBeenCalled();
  });

  it("filters to .view and .txt files by default, with an All files fallback", async () => {
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });

    await handleOpenViewFile(event);

    expect(showOpenDialog).toHaveBeenCalledWith(
      fakeWindow,
      expect.objectContaining({
        properties: ["openFile"],
        filters: [
          { name: "View files", extensions: ["view", "txt"] },
          { name: "All files", extensions: ["*"] },
        ],
      })
    );
  });

  it("refuses a file over the byte-size cap without reading it", async () => {
    const filePath = path.join(workDir, "huge.view");
    writeFileSync(filePath, "x".repeat(1_000_001));
    showOpenDialog.mockResolvedValue({
      canceled: false,
      filePaths: [filePath],
    });

    const result = await handleOpenViewFile(event);

    expect(result.canceled).toBe(false);
    expect(result.content).toBeNull();
    expect(result.viewRules).toBeUndefined();
    expect(result.error).toMatch(/1000000/);
  });

  it("refuses a rule count over the cap", async () => {
    const filePath = path.join(workDir, "huge.view");
    const rules = Array.from({ length: 2001 }, (_, i) => `/dir${i}`);
    writeFileSync(filePath, rules.join("\n"));
    showOpenDialog.mockResolvedValue({
      canceled: false,
      filePaths: [filePath],
    });

    const result = await handleOpenViewFile(event);

    expect(result.canceled).toBe(false);
    expect(result.content).toBeNull();
    expect(result.viewRules).toBeUndefined();
    expect(result.error).toMatch(/2000/);
  });

  it("surfaces a read error without a path", async () => {
    const missing = path.join(workDir, "gone.view");
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [missing] });

    const result = await handleOpenViewFile(event);

    expect(result.canceled).toBe(false);
    expect(result.content).toBeNull();
    expect(result.viewRules).toBeUndefined();
    expect(typeof result.error).toBe("string");
    expect(result.error).not.toContain(workDir);
  });
});
