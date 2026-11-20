// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { confirmPluginInstall, describeInstall } from "../confirmPluginInstall";

const { showMessageBox, fromWebContents } = vi.hoisted(() => ({
  showMessageBox: vi.fn(),
  fromWebContents: vi.fn(),
}));
vi.mock("electron", () => ({
  dialog: { showMessageBox },
  BrowserWindow: { fromWebContents },
}));

const request = {
  pluginId: "@acme/demo",
  version: "1.0.0",
  zipName: "demo.zip",
};

beforeEach(() => {
  showMessageBox.mockReset();
  fromWebContents.mockReset();
});

describe("describeInstall", () => {
  it("names the plugin, version and file for a new install", () => {
    const { message, detail, confirm } = describeInstall(request);

    expect(message).toBe("Install @acme/demo 1.0.0?");
    expect(detail).toContain("demo.zip");
    expect(detail).toContain("run code");
    expect(confirm).toBe("Install");
  });

  it("names both versions for a replacement", () => {
    const { message, confirm } = describeInstall({
      ...request,
      existingVersion: "0.9.0",
    });

    expect(message).toBe("Replace @acme/demo 0.9.0 with version 1.0.0?");
    expect(confirm).toBe("Replace");
  });

  it("escapes control characters from the zip", () => {
    const { message } = describeInstall({
      ...request,
      version: "1.0.0‮",
    });

    expect(message).not.toContain("‮");
  });
});

describe("confirmPluginInstall", () => {
  it.each([
    [0, true],
    [1, false],
  ])(
    "maps response %s to %s, with Cancel as the default",
    async (response, ok) => {
      showMessageBox.mockResolvedValue({ response });

      expect(await confirmPluginInstall(undefined, request)).toBe(ok);
      const options = showMessageBox.mock.calls[0][0];
      expect(options.buttons[options.defaultId]).toBe("Cancel");
      expect(options.cancelId).toBe(options.defaultId);
    }
  );

  it("parents the dialog to the sender's window", async () => {
    const window = { id: 1 };
    fromWebContents.mockReturnValue(window);
    showMessageBox.mockResolvedValue({ response: 1 });

    await confirmPluginInstall({} as Electron.WebContents, request);

    expect(showMessageBox.mock.calls[0][0]).toBe(window);
  });
});
