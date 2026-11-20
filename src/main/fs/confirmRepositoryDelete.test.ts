// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  confirmRepositoryDelete,
  uncommittedChangesWarning,
} from "./confirmRepositoryDelete";

import type { BrowserWindow } from "electron";

const { showMessageBox } = vi.hoisted(() => ({ showMessageBox: vi.fn() }));
vi.mock("electron", () => ({ dialog: { showMessageBox } }));

const parent = {} as BrowserWindow;

beforeEach(() => {
  showMessageBox.mockReset();
});

describe("confirmRepositoryDelete", () => {
  it.each([
    [0, true],
    [1, false],
  ])("returns %s's answer", async (response, confirmed) => {
    showMessageBox.mockResolvedValue({ response });

    expect(await confirmRepositoryDelete(parent, "/repos/game", 0)).toBe(
      confirmed
    );
  });

  it("names the folder and defaults to Cancel", async () => {
    showMessageBox.mockResolvedValue({ response: 1 });

    await confirmRepositoryDelete(parent, "/repos/game", 2);

    const options = showMessageBox.mock.calls[0][1];
    expect(options.message).toContain("/repos/game");
    expect(options.buttons[options.defaultId]).toBe("Cancel");
    expect(options.cancelId).toBe(options.defaultId);
    expect(options.detail).toContain("2 uncommitted changes");
  });
});

describe("uncommittedChangesWarning", () => {
  it.each([
    [null, "could not check"],
    [0, "no uncommitted changes"],
    [1, "1 uncommitted change,"],
    [5, "5 uncommitted changes"],
  ])("describes %s", (count, text) => {
    expect(uncommittedChangesWarning(count)).toContain(text);
  });
});
