// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { openDirectoryForPurpose } from "./openDirectoryDialog";

import type { BrowserWindow } from "electron";

const { showOpenDialog, recordDialogPick } = vi.hoisted(() => ({
  showOpenDialog: vi.fn(),
  recordDialogPick: vi.fn(),
}));

vi.mock("electron", () => ({ dialog: { showOpenDialog } }));
vi.mock("./repositoryRegistry", () => ({ recordDialogPick }));
vi.mock("electron-log", () => ({
  default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const window = {} as BrowserWindow;
const existing = mkdtempSync(path.join(tmpdir(), "dialog-default-"));

afterAll(() => {
  rmSync(existing, { recursive: true, force: true });
});
beforeEach(() => {
  showOpenDialog.mockReset();
  showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ["/picked"] });
  recordDialogPick.mockReset();
});

const dialogOptions = () => showOpenDialog.mock.calls[0][1];

describe("openDirectoryForPurpose", () => {
  it.each([
    ["existing-repository", "Add an Existing Repository", "Add Repository"],
    [
      "new-repository-location",
      "Choose Where to Create the Repository",
      "Choose",
    ],
  ])(
    "titles the dialog for %s from main's own wording",
    async (purpose, title, buttonLabel) => {
      await openDirectoryForPurpose(window, purpose, existing);

      expect(dialogOptions()).toEqual({
        title,
        buttonLabel,
        properties: ["openDirectory"],
        defaultPath: existing,
      });
    }
  );

  it.each([undefined, "", "view-file", 42])(
    "gives the purpose %j the generic wording",
    async (purpose) => {
      await openDirectoryForPurpose(window, purpose, existing);

      expect(dialogOptions()).toMatchObject({
        title: "Open Folder",
        buttonLabel: "Open Folder",
      });
    }
  );

  it("records the pick with its purpose", async () => {
    expect(
      await openDirectoryForPurpose(window, "new-repository-location", existing)
    ).toEqual({ canceled: false, path: "/picked" });
    expect(recordDialogPick).toHaveBeenCalledExactlyOnceWith(
      "/picked",
      "new-repository-location"
    );
  });

  it("records nothing when the dialog is cancelled", async () => {
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });

    expect(
      await openDirectoryForPurpose(window, "existing-repository", existing)
    ).toEqual({ canceled: true, path: null });
    expect(recordDialogPick).not.toHaveBeenCalled();
  });

  it.each([path.join(existing, "gone"), 42, undefined])(
    "leaves out a default path that is missing or not a string (%j)",
    async (defaultPath) => {
      await openDirectoryForPurpose(window, "existing-repository", defaultPath);

      expect(dialogOptions()).not.toHaveProperty("defaultPath");
    }
  );

  it("refuses without a dialog when there is no window", async () => {
    expect(
      await openDirectoryForPurpose(null, "existing-repository", existing)
    ).toEqual({ canceled: true, path: null });
    expect(showOpenDialog).not.toHaveBeenCalled();
  });
});
