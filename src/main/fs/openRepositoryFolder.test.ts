// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { openRepositoryFolder } from "./openRepositoryFolder";

const { showItemInFolder, openPath, known } = vi.hoisted(() => ({
  showItemInFolder: vi.fn(),
  openPath: vi.fn(),
  known: {} as Record<string, string>,
}));

vi.mock("electron", () => ({ shell: { showItemInFolder, openPath } }));
vi.mock("electron-log", () => ({
  default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("./repositoryRegistry", () => ({
  findKnownRepository: (key: unknown) =>
    typeof key === "string" ? (known[key] ?? null) : null,
}));

beforeEach(() => {
  showItemInFolder.mockClear();
  openPath.mockClear();
  for (const key of Object.keys(known)) delete known[key];
});

describe("openRepositoryFolder", () => {
  it("reveals the path main registered for the key", () => {
    known["key-1"] = "/repos/game";

    expect(openRepositoryFolder("key-1")).toEqual({ ok: true });
    expect(showItemInFolder).toHaveBeenCalledExactlyOnceWith("/repos/game");
    // openPath would launch a swapped-in executable or .app.
    expect(openPath).not.toHaveBeenCalled();
  });

  it("refuses an unregistered key without touching the shell", () => {
    expect(openRepositoryFolder("unknown")).toEqual({
      ok: false,
      reason: "not-registered",
    });
    expect(showItemInFolder).not.toHaveBeenCalled();
  });

  it("refuses a path sent in place of a key", () => {
    known["key-1"] = "/repos/game";
    expect(openRepositoryFolder("/repos/game")).toEqual({
      ok: false,
      reason: "not-registered",
    });
    expect(showItemInFolder).not.toHaveBeenCalled();
  });

  it.each([undefined, null, 42, {}, ""])("refuses %j", (value) => {
    expect(openRepositoryFolder(value)).toEqual({
      ok: false,
      reason: "not-registered",
    });
    expect(showItemInFolder).not.toHaveBeenCalled();
  });
});
