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

const { rows } = vi.hoisted(() => ({
  rows: {} as Record<string, { path: string; source: string }>,
}));

vi.mock("../database/database", () => ({
  addKnownRepository: (key: string, repoPath: string, source: string) => {
    rows[key] ??= { path: repoPath, source };
  },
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

const activate = vi.fn((_p: string) => true);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});
beforeEach(() => {
  for (const key of Object.keys(rows)) delete rows[key];
  activate.mockReset();
  activate.mockReturnValue(true);
});

describe("loadRepository", () => {
  it("activates a valid repository without registering it", async () => {
    expect(await loadRepository(elsewhere, "", activate)).toBe(true);
    expect(activate).toHaveBeenCalledWith(elsewhere);
    expect(Object.keys(rows)).toHaveLength(0);
  });

  it("returns false for a path that is not a repository", async () => {
    activate.mockReturnValue(false);
    expect(await loadRepository(elsewhere, "", activate)).toBe(false);
  });

  it("returns false when activation throws", async () => {
    activate.mockImplementation(() => {
      throw new Error("boom");
    });
    expect(await loadRepository(elsewhere, "", activate)).toBe(false);
  });

  it("does not register another repository while one is loaded", async () => {
    await loadRepository(elsewhere, outer, activate);
    expect(Object.keys(rows)).toHaveLength(0);
  });

  it("does not register a reload of the loaded root", async () => {
    await loadRepository(outer, outer, activate);
    expect(Object.keys(rows)).toHaveLength(0);
  });

  it("does not register a nested repository when the loaded root is unregistered", async () => {
    expect(await loadRepository(nested, outer, activate)).toBe(true);
    expect(Object.keys(rows)).toHaveLength(0);
  });

  it("registers a repository nested in a registered root", async () => {
    rows[hashRepositoryPath(outer)] = { path: outer, source: "cli" };

    expect(await loadRepository(nested, outer, activate)).toBe(true);
    expect(rows[hashRepositoryPath(nested)]).toEqual({
      path: nested,
      source: "nested",
    });
  });

  it("does not register a nested path that failed to load", async () => {
    rows[hashRepositoryPath(outer)] = { path: outer, source: "cli" };
    activate.mockReturnValue(false);
    await loadRepository(nested, outer, activate);
    expect(rows[hashRepositoryPath(nested)]).toBeUndefined();
  });

  it("does not register a nested path with a launchable name", async () => {
    rows[hashRepositoryPath(outer)] = { path: outer, source: "cli" };
    const bundle = path.join(outer, "nested.app");
    mkdirSync(bundle);
    await loadRepository(bundle, outer, activate);
    expect(rows[hashRepositoryPath(bundle)]).toBeUndefined();
  });

  it("redeems a dialog ticket for the picked path", async () => {
    recordDialogPick(elsewhere, "existing-repository");
    await loadRepository(elsewhere, "", activate);
    expect(rows[hashRepositoryPath(elsewhere)]?.source).toBe("dialog");
  });

  it("leaves a dialog ticket unredeemed when the load fails", async () => {
    activate.mockReturnValue(false);
    recordDialogPick(elsewhere, "existing-repository");
    await loadRepository(elsewhere, "", activate);
    expect(Object.keys(rows)).toHaveLength(0);
  });
});
