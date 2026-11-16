// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, mkdirSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

import { hashRepositoryPath } from "@shared/hashRepositoryPath";
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  deleteRepository,
  REPOSITORY_CHECK_TIMEOUT_MS,
} from "./deleteRepository";

const { known, removeRecentProject, forgetKnownRepository, logError, logWarn } =
  vi.hoisted(() => {
    const known = {} as Record<string, string>;
    return {
      known,
      removeRecentProject: vi.fn(),
      forgetKnownRepository: vi.fn((key: string) => {
        delete known[key];
      }),
      logError: vi.fn(),
      logWarn: vi.fn(),
    };
  });

vi.mock("electron-log", () => ({
  default: { warn: logWarn, error: logError, info: vi.fn() },
}));
vi.mock("./repositoryRegistry", () => ({
  findKnownRepository: (key: unknown) =>
    typeof key === "string" ? (known[key] ?? null) : null,
  forgetKnownRepository,
}));
vi.mock("../database/database", () => ({ removeRecentProject }));

const root = mkdtempSync(path.join(tmpdir(), "delete-repo-"));
let repo: string;
const isRepository = vi.fn(async (_p: string) => true);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});
beforeEach(() => {
  repo = mkdtempSync(path.join(root, "game-"));
  mkdirSync(path.join(repo, ".lore"));
  for (const key of Object.keys(known)) delete known[key];
  isRepository.mockClear();
  isRepository.mockResolvedValue(true);
  removeRecentProject.mockReset();
  forgetKnownRepository.mockClear();
  logError.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("deleteRepository", () => {
  // Once rm has run the folder is gone; reporting failure would keep a dead
  // entry in the renderer's list.
  it("still succeeds when dropping the registry row fails after rm", async () => {
    known["key-1"] = repo;
    forgetKnownRepository.mockImplementationOnce(() => {
      throw new Error("database is locked");
    });

    expect(await deleteRepository("key-1", isRepository)).toEqual({
      ok: true,
    });
    expect(existsSync(repo)).toBe(false);
    expect(removeRecentProject).toHaveBeenCalledWith(repo);
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it("drops the canonical row too when deleting by a legacy key", async () => {
    known["legacy-key"] = repo;

    expect(await deleteRepository("legacy-key", isRepository)).toEqual({
      ok: true,
    });
    expect(forgetKnownRepository).toHaveBeenCalledWith("legacy-key");
    expect(forgetKnownRepository).toHaveBeenCalledWith(
      hashRepositoryPath(repo)
    );
  });

  it("still succeeds when dropping the recent entry fails after rm", async () => {
    known["key-1"] = repo;
    removeRecentProject.mockImplementationOnce(() => {
      throw new Error("database is locked");
    });

    expect(await deleteRepository("key-1", isRepository)).toEqual({
      ok: true,
    });
    expect(existsSync(repo)).toBe(false);
    expect(forgetKnownRepository).toHaveBeenCalledWith("key-1");
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it("removes the registered path, its registry row and its recent entry", async () => {
    known["key-1"] = repo;

    expect(await deleteRepository("key-1", isRepository)).toEqual({
      ok: true,
    });
    expect(isRepository).toHaveBeenCalledWith(repo);
    expect(existsSync(repo)).toBe(false);
    expect(known["key-1"]).toBeUndefined();
    expect(removeRecentProject).toHaveBeenCalledWith(repo);
  });

  it("refuses an unregistered key without checking or deleting", async () => {
    expect(await deleteRepository("unknown", isRepository)).toEqual({
      ok: false,
      reason: "not-registered",
    });
    expect(isRepository).not.toHaveBeenCalled();
    expect(existsSync(repo)).toBe(true);
  });

  it("refuses a path sent in place of a key", async () => {
    known["key-1"] = repo;
    expect(await deleteRepository(repo, isRepository)).toEqual({
      ok: false,
      reason: "not-registered",
    });
    expect(existsSync(repo)).toBe(true);
  });

  it.each([undefined, null, 42, {}, ""])("refuses %j", async (value) => {
    expect(await deleteRepository(value, isRepository)).toEqual({
      ok: false,
      reason: "not-registered",
    });
    expect(isRepository).not.toHaveBeenCalled();
  });

  it("refuses a registered path that is no longer a repository, keeping the row", async () => {
    known["key-1"] = repo;
    isRepository.mockResolvedValue(false);

    expect(await deleteRepository("key-1", isRepository)).toEqual({
      ok: false,
      reason: "not-a-repository",
    });
    expect(existsSync(repo)).toBe(true);
    expect(known["key-1"]).toBe(repo);
    expect(removeRecentProject).not.toHaveBeenCalled();
  });

  it("treats a failing repository check as not a repository", async () => {
    known["key-1"] = repo;
    isRepository.mockRejectedValue(new Error("boom"));

    expect(await deleteRepository("key-1", isRepository)).toEqual({
      ok: false,
      reason: "not-a-repository",
    });
    expect(existsSync(repo)).toBe(true);
  });

  it("refuses without deleting when the repository check hangs", async () => {
    vi.useFakeTimers();
    known["key-1"] = repo;
    isRepository.mockReturnValueOnce(new Promise<boolean>(() => {}));

    const result = deleteRepository("key-1", isRepository);
    await vi.advanceTimersByTimeAsync(REPOSITORY_CHECK_TIMEOUT_MS);

    expect(await result).toEqual({ ok: false, reason: "not-a-repository" });
    expect(existsSync(repo)).toBe(true);
  });

  // The SDK call has no cancel; the log must not suggest it was stopped.
  it("logs a timed-out check as abandoned, not cancelled", async () => {
    vi.useFakeTimers();
    known["key-1"] = repo;
    isRepository.mockReturnValueOnce(new Promise<boolean>(() => {}));
    logWarn.mockClear();

    const result = deleteRepository("key-1", isRepository);
    await vi.advanceTimersByTimeAsync(REPOSITORY_CHECK_TIMEOUT_MS);
    await result;

    const messages = logWarn.mock.calls.map(([message]) => String(message));
    expect(messages).toContainEqual(
      expect.stringContaining(
        "Repository check timed out after 30 s; abandoned (the status call may still be running), not deleting"
      )
    );
    expect(messages.join("\n")).not.toMatch(/cancel/i);
  });
});
