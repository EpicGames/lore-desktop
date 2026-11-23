// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

import { hashRepositoryPath } from "@shared/hashRepositoryPath";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { loadRepository } from "./loadRepository";
import { recordDialogPick } from "./repositoryRegistry";
import { normalizeRepositoryPath } from "../utils/normalizeRepositoryPath";

const { rows, backfill } = vi.hoisted(() => ({
  rows: {} as Record<string, { path: string; source: string }>,
  backfill: vi.fn(),
}));

vi.mock("../database/database", () => ({
  addKnownRepository: (key: string, repoPath: string, source: string) => {
    rows[key] ??= { path: repoPath, source };
  },
  backfillKnownRepositoryIdentity: backfill,
  findKnownRepositoryPath: (key: string) => rows[key]?.path ?? null,
  removeKnownRepository: (key: string) => {
    delete rows[key];
  },
}));
vi.mock("electron-log", () => ({
  default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const root = normalizeRepositoryPath(
  mkdtempSync(path.join(tmpdir(), "load-repo-"))
);
const outer = path.join(root, "outer");
const nested = path.join(outer, "plugins", "nested");
const elsewhere = path.join(root, "elsewhere");
mkdirSync(nested, { recursive: true });
mkdirSync(elsewhere);
for (const repo of [outer, nested, elsewhere]) {
  mkdirSync(path.join(repo, ".lore"));
}

const activate = vi.fn((_p: string) => true);
const askUser = vi.fn(async (_shownPath: string) => false);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});
beforeEach(() => {
  for (const key of Object.keys(rows)) delete rows[key];
  activate.mockReset();
  activate.mockReturnValue(true);
  askUser.mockReset();
  askUser.mockResolvedValue(false);
});

describe("loadRepository", () => {
  it("activates a registered repository without asking", async () => {
    rows[hashRepositoryPath(elsewhere)] = { path: elsewhere, source: "cli" };

    expect(await loadRepository(elsewhere, "", activate, askUser)).toBe(true);
    expect(activate).toHaveBeenCalledWith(elsewhere);
    expect(askUser).not.toHaveBeenCalled();
  });

  // The renderer cannot make an unknown folder the trusted root.
  it("refuses an unknown repository without the user's yes, activating nothing", async () => {
    expect(await loadRepository(elsewhere, "", activate, askUser)).toBe(false);
    expect(askUser).toHaveBeenCalledExactlyOnceWith(elsewhere);
    expect(activate).not.toHaveBeenCalled();
    expect(Object.keys(rows)).toHaveLength(0);
  });

  it("activates and registers an unknown repository the user approves", async () => {
    askUser.mockResolvedValue(true);

    expect(await loadRepository(elsewhere, "", activate, askUser)).toBe(true);
    expect(activate).toHaveBeenCalledWith(elsewhere);
    expect(rows[hashRepositoryPath(elsewhere)]?.source).toBe("confirmed");
  });

  it("treats a failing dialog as a refusal", async () => {
    askUser.mockRejectedValue(new Error("no window"));

    expect(await loadRepository(elsewhere, "", activate, askUser)).toBe(false);
    expect(activate).not.toHaveBeenCalled();
  });

  it("does not ask about a folder without a repository marker", async () => {
    const plain = mkdtempSync(path.join(root, "plain-"));

    expect(await loadRepository(plain, "", activate, askUser)).toBe(false);
    expect(askUser).not.toHaveBeenCalled();
  });

  it.each([
    ["a relative path", "repo"],
    ["a traversal", "/a/../b"],
    ["a non-string", 42],
  ])("refuses %s without asking", async (_label, candidate) => {
    expect(await loadRepository(candidate, "", activate, askUser)).toBe(false);
    expect(askUser).not.toHaveBeenCalled();
    expect(activate).not.toHaveBeenCalled();
  });

  it("returns false for a path that is not a repository", async () => {
    rows[hashRepositoryPath(elsewhere)] = { path: elsewhere, source: "cli" };
    activate.mockReturnValue(false);
    expect(await loadRepository(elsewhere, "", activate, askUser)).toBe(false);
  });

  it("returns false when activation throws", async () => {
    rows[hashRepositoryPath(elsewhere)] = { path: elsewhere, source: "cli" };
    activate.mockImplementation(() => {
      throw new Error("boom");
    });
    expect(await loadRepository(elsewhere, "", activate, askUser)).toBe(false);
  });

  it("does not register another repository while one is loaded", async () => {
    await loadRepository(elsewhere, outer, activate, askUser);
    expect(Object.keys(rows)).toHaveLength(0);
  });

  it("reloads the loaded root without asking or registering it", async () => {
    expect(await loadRepository(outer, outer, activate, askUser)).toBe(true);
    expect(askUser).not.toHaveBeenCalled();
    expect(Object.keys(rows)).toHaveLength(0);
  });

  it("asks about a nested repository when the loaded root is unregistered", async () => {
    expect(await loadRepository(nested, outer, activate, askUser)).toBe(false);
    expect(askUser).toHaveBeenCalledExactlyOnceWith(nested);
    expect(Object.keys(rows)).toHaveLength(0);
  });

  it("registers a repository nested in a registered root", async () => {
    rows[hashRepositoryPath(outer)] = { path: outer, source: "cli" };

    expect(await loadRepository(nested, outer, activate, askUser)).toBe(true);
    expect(rows[hashRepositoryPath(nested)]).toEqual({
      path: nested,
      source: "nested",
    });
  });

  it("does not register a nested path that failed to load", async () => {
    rows[hashRepositoryPath(outer)] = { path: outer, source: "cli" };
    activate.mockReturnValue(false);
    await loadRepository(nested, outer, activate, askUser);
    expect(rows[hashRepositoryPath(nested)]).toBeUndefined();
  });

  it("does not register a nested path with a launchable name", async () => {
    rows[hashRepositoryPath(outer)] = { path: outer, source: "cli" };
    const bundle = path.join(outer, "nested.app");
    mkdirSync(bundle);
    await loadRepository(bundle, outer, activate, askUser);
    expect(rows[hashRepositoryPath(bundle)]).toBeUndefined();
  });

  it("redeems a dialog ticket for the picked path without asking", async () => {
    recordDialogPick(elsewhere, "existing-repository");
    expect(await loadRepository(elsewhere, "", activate, askUser)).toBe(true);
    expect(askUser).not.toHaveBeenCalled();
    expect(rows[hashRepositoryPath(elsewhere)]?.source).toBe("dialog");
  });

  it("leaves a dialog ticket unredeemed when the load fails", async () => {
    activate.mockReturnValue(false);
    recordDialogPick(elsewhere, "existing-repository");
    await loadRepository(elsewhere, "", activate, askUser);
    expect(Object.keys(rows)).toHaveLength(0);
  });
});

describe("loadRepository and admitted identity", () => {
  it("backfills the identity of a registered repository it loads", async () => {
    rows[hashRepositoryPath(elsewhere)] = { path: elsewhere, source: "cli" };
    backfill.mockClear();

    await loadRepository(elsewhere, "", activate, askUser);

    expect(backfill).toHaveBeenCalledWith(
      elsewhere,
      expect.objectContaining({ dev: expect.any(String) })
    );
  });

  it("records nothing when the load fails", async () => {
    rows[hashRepositoryPath(elsewhere)] = { path: elsewhere, source: "cli" };
    activate.mockReturnValue(false);
    backfill.mockClear();

    await loadRepository(elsewhere, "", activate, askUser);

    expect(backfill).not.toHaveBeenCalled();
  });
});
