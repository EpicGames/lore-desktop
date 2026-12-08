// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { createGrantConfirmer, defaultShowMessageBox } from "../confirmGrant";

const { showMessageBox, getFocusedWindow } = vi.hoisted(() => ({
  showMessageBox: vi.fn(),
  getFocusedWindow: vi.fn(),
}));
vi.mock("electron", () => ({
  dialog: { showMessageBox },
  BrowserWindow: { getFocusedWindow },
}));

type Answer = { response: number };

function deferred() {
  let resolve!: (value: Answer) => void;
  const promise = new Promise<Answer>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

beforeEach(() => {
  showMessageBox.mockReset();
  getFocusedWindow.mockReset();
});

describe("createGrantConfirmer", () => {
  it("grants only when the user picks Share diagnostics", async () => {
    const show = vi.fn().mockResolvedValue({ response: 0 });
    const { confirm } = createGrantConfirmer({ showMessageBox: show });

    await expect(confirm()).resolves.toBe(true);
  });

  it.each([1, 2, -1])("declines on response %d", async (response) => {
    const show = vi.fn().mockResolvedValue({ response });
    const { confirm } = createGrantConfirmer({ showMessageBox: show });

    await expect(confirm()).resolves.toBe(false);
  });

  it("makes Don't share the default and the cancel answer", async () => {
    const show = vi.fn().mockResolvedValue({ response: 1 });
    const { confirm } = createGrantConfirmer({ showMessageBox: show });

    await confirm();

    const opts = show.mock.calls[0][0];
    expect(opts.type).toBe("question");
    expect(opts.title).toBe("Lore Desktop");
    expect(opts.message).toBe("Share diagnostics with Epic?");
    expect(opts.buttons).toEqual(["Share diagnostics", "Don't share"]);
    expect(opts.buttons[opts.defaultId]).toBe("Don't share");
    expect(opts.buttons[opts.cancelId]).toBe("Don't share");
  });

  it("shows one dialog at a time and shares its answer", async () => {
    const answer = deferred();
    const show = vi.fn().mockReturnValue(answer.promise);
    const { confirm } = createGrantConfirmer({ showMessageBox: show });

    const first = confirm();
    const second = confirm();
    answer.resolve({ response: 0 });

    expect(second).toBe(first);
    await expect(first).resolves.toBe(true);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it("asks again once the open dialog has been answered", async () => {
    const show = vi.fn().mockResolvedValue({ response: 0 });
    const { confirm } = createGrantConfirmer({ showMessageBox: show });

    await confirm();
    await confirm();

    expect(show).toHaveBeenCalledTimes(2);
  });

  it("declines without a dialog for 30 s after a decline", async () => {
    let clock = 1_000;
    const show = vi.fn().mockResolvedValue({ response: 1 });
    const { confirm } = createGrantConfirmer({
      showMessageBox: show,
      now: () => clock,
    });

    await confirm();
    clock += 29_999;
    await expect(confirm()).resolves.toBe(false);
    expect(show).toHaveBeenCalledTimes(1);

    clock += 1;
    show.mockResolvedValue({ response: 0 });
    await expect(confirm()).resolves.toBe(true);
    expect(show).toHaveBeenCalledTimes(2);
  });

  it("declines when the dialog throws", async () => {
    const show = vi.fn().mockRejectedValue(new Error("no window"));
    const { confirm } = createGrantConfirmer({ showMessageBox: show });

    await expect(confirm()).resolves.toBe(false);
  });

  it("declines when the dialog throws synchronously", async () => {
    const show = vi.fn(() => {
      throw new Error("no window");
    });
    const { confirm } = createGrantConfirmer({ showMessageBox: show });

    await expect(confirm()).resolves.toBe(false);
  });
});

describe("defaultShowMessageBox", () => {
  it("parents the dialog to the focused window", async () => {
    const win = { id: 1 };
    getFocusedWindow.mockReturnValue(win);
    showMessageBox.mockResolvedValue({ response: 1 });

    await defaultShowMessageBox({ message: "m" });

    expect(showMessageBox).toHaveBeenCalledWith(win, { message: "m" });
  });

  it("shows an unparented dialog when no window is focused", async () => {
    getFocusedWindow.mockReturnValue(null);
    showMessageBox.mockResolvedValue({ response: 1 });

    await defaultShowMessageBox({ message: "m" });

    expect(showMessageBox).toHaveBeenCalledWith({ message: "m" });
  });
});
