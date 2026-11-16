// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { applyAppIdentity, STABLE_USER_DATA_DIR } from "../appIdentity";

const APP_DATA = "/home/tester/Application Support";

const setPath = vi.fn();
const getPath = vi.fn((name: string) => {
  if (name === "appData") return APP_DATA;
  return path.join("/tmp", name);
});
// Default to a name that differs from the stable dir so tests prove the
// pinned path does NOT derive from app.getName()/setName().
const getName = vi.fn(() => "Lore Desktop");

vi.mock("electron", () => ({
  app: {
    getPath: (name: string) => getPath(name),
    setPath: (name: string, value: string) => setPath(name, value),
    getName: () => getName(),
  },
}));

const existsSync = vi.fn(() => true);
const mkdirSync = vi.fn();

vi.mock("fs", () => ({
  existsSync: (p: string) => existsSync(p),
  mkdirSync: (p: string, opts?: unknown) => mkdirSync(p, opts),
}));

describe("applyAppIdentity", () => {
  beforeEach(() => {
    setPath.mockClear();
    getPath.mockClear();
    getName.mockClear();
    existsSync.mockClear();
    mkdirSync.mockClear();
    existsSync.mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("pins userData to {appData}/lore-desktop regardless of the app name", () => {
    applyAppIdentity();

    expect(setPath).toHaveBeenCalledWith(
      "userData",
      path.join(APP_DATA, STABLE_USER_DATA_DIR)
    );
    // The stable dir is a hardcoded constant, not derived from the mutable
    // app name — so setName ordering can never move the data directory.
    expect(STABLE_USER_DATA_DIR).toBe("lore-desktop");
    expect(setPath).toHaveBeenCalledTimes(1);
  });

  it("creates the data directory when it does not yet exist", () => {
    existsSync.mockReturnValue(false);

    applyAppIdentity();

    const expected = path.join(APP_DATA, STABLE_USER_DATA_DIR);
    expect(mkdirSync).toHaveBeenCalledWith(expected, { recursive: true });
    expect(setPath).toHaveBeenCalledWith("userData", expected);
  });

  it("does not recreate the data directory when it already exists", () => {
    existsSync.mockReturnValue(true);

    applyAppIdentity();

    expect(mkdirSync).not.toHaveBeenCalled();
  });

  it("is idempotent — pins the same path on repeated calls", () => {
    applyAppIdentity();
    applyAppIdentity();

    const expected = path.join(APP_DATA, STABLE_USER_DATA_DIR);
    expect(setPath).toHaveBeenNthCalledWith(1, "userData", expected);
    expect(setPath).toHaveBeenNthCalledWith(2, "userData", expected);
  });
});
