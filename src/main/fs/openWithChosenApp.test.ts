// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { EventEmitter } from "events";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { spawn, execFile, showOpenDialog } = vi.hoisted(() => ({
  spawn: vi.fn(),
  execFile: vi.fn(),
  showOpenDialog: vi.fn(),
}));

vi.mock("child_process", () => ({ spawn, execFile }));
vi.mock("electron", () => ({ dialog: { showOpenDialog } }));

const { openWithChosenApp } = await import("./openWithChosenApp");

const realPlatform = process.platform;
const setPlatform = (platform: NodeJS.Platform) =>
  Object.defineProperty(process, "platform", { value: platform });

beforeEach(() => {
  spawn.mockReset();
  execFile.mockReset();
  showOpenDialog.mockReset();
  execFile.mockImplementation((_cmd, _args, cb) => cb(null, "", ""));
});
afterEach(() => setPlatform(realPlatform));

describe("openWithChosenApp", () => {
  it("shows the Windows Open with dialog, passing the path verbatim", async () => {
    setPlatform("win32");
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
    spawn.mockImplementation(() => {
      queueMicrotask(() => child.emit("spawn"));
      return child;
    });

    await openWithChosenApp("C:\\repo\\my file.txt", null);

    const [command, args, options] = spawn.mock.calls[0];
    expect(command).toMatch(/System32[\\/]rundll32\.exe$/);
    expect(args).toEqual(["shell32.dll,OpenAs_RunDLL C:\\repo\\my file.txt"]);
    expect(options).toMatchObject({ windowsVerbatimArguments: true });
    expect(child.unref).toHaveBeenCalled();
  });

  it("opens the file with the app picked on macOS", async () => {
    setPlatform("darwin");
    showOpenDialog.mockResolvedValue({
      canceled: false,
      filePaths: ["/Applications/TextEdit.app"],
    });

    await openWithChosenApp("/repo/a.txt", null);

    expect(execFile.mock.calls[0].slice(0, 2)).toEqual([
      "/usr/bin/open",
      ["-a", "/Applications/TextEdit.app", "/repo/a.txt"],
    ]);
  });

  it("does nothing when the macOS picker is cancelled", async () => {
    setPlatform("darwin");
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });

    await openWithChosenApp("/repo/a.txt", null);

    expect(execFile).not.toHaveBeenCalled();
  });

  it("refuses on Linux", async () => {
    setPlatform("linux");
    await expect(openWithChosenApp("/repo/a.txt", null)).rejects.toThrow();
  });
});
