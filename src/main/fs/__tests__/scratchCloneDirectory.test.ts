// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync } from "fs";
import { mkdir, mkdtemp, rm, stat } from "fs/promises";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createScratchCloneDirectory,
  deleteScratchClone,
  isScratchClonePath,
} from "../scratchCloneDirectory";

const SCRATCH_PARENT = path.join(os.tmpdir(), "lore-desktop-preview-clone");

afterEach(async () => {
  await rm(SCRATCH_PARENT, { recursive: true, force: true });
});

describe("createScratchCloneDirectory", () => {
  it("returns a path under the scratch parent, without creating the leaf", async () => {
    const target = await createScratchCloneDirectory();

    expect(path.dirname(target)).toBe(SCRATCH_PARENT);
    expect(existsSync(SCRATCH_PARENT)).toBe(true);
    expect(existsSync(target)).toBe(false);
  });

  it("gives each call its own directory", async () => {
    const first = await createScratchCloneDirectory();
    const second = await createScratchCloneDirectory();
    expect(first).not.toBe(second);
  });

  it("creates a directory, not a file, for the parent", async () => {
    await createScratchCloneDirectory();
    expect((await stat(SCRATCH_PARENT)).isDirectory()).toBe(true);
  });
});

describe("deleteScratchClone", () => {
  const isRepository = vi.fn(async (_p: string) => true);

  beforeEach(() => {
    isRepository.mockClear();
    isRepository.mockResolvedValue(true);
  });

  it("deletes a scratch clone this process minted, once", async () => {
    const target = await createScratchCloneDirectory();
    await mkdir(target);

    expect(await deleteScratchClone(target, isRepository)).toEqual({
      ok: true,
    });
    expect(existsSync(target)).toBe(false);
    expect(isScratchClonePath(target)).toBe(false);
  });

  it("refuses a path it did not mint, without checking or deleting", async () => {
    const elsewhere = await mkdtemp(path.join(os.tmpdir(), "not-scratch-"));
    try {
      expect(await deleteScratchClone(elsewhere, isRepository)).toEqual({
        ok: false,
        reason: "not-registered",
      });
      expect(isRepository).not.toHaveBeenCalled();
      expect(existsSync(elsewhere)).toBe(true);
    } finally {
      await rm(elsewhere, { recursive: true, force: true });
    }
  });

  it("refuses a sibling of a minted path", async () => {
    const target = await createScratchCloneDirectory();
    const sibling = path.join(path.dirname(target), "other");
    await mkdir(sibling);

    expect(await deleteScratchClone(sibling, isRepository)).toEqual({
      ok: false,
      reason: "not-registered",
    });
    expect(existsSync(sibling)).toBe(true);
  });

  it("refuses a minted path that is not a finished repository", async () => {
    const target = await createScratchCloneDirectory();
    await mkdir(target);
    isRepository.mockResolvedValue(false);

    expect(await deleteScratchClone(target, isRepository)).toEqual({
      ok: false,
      reason: "not-a-repository",
    });
    expect(existsSync(target)).toBe(true);
  });

  // isLoreRepository (the production isRepository) can now reject instead of
  // resolving false; this path has no retry, so it's treated the same as a
  // clean refusal rather than left to reject the IPC call.
  it("refuses a minted path when the repository check rejects", async () => {
    const target = await createScratchCloneDirectory();
    await mkdir(target);
    isRepository.mockRejectedValue(new Error("no lore service"));

    expect(await deleteScratchClone(target, isRepository)).toEqual({
      ok: false,
      reason: "not-a-repository",
    });
    expect(existsSync(target)).toBe(true);
  });

  it.each([undefined, null, 42, ""])("refuses %j", async (value) => {
    expect(await deleteScratchClone(value, isRepository)).toEqual({
      ok: false,
      reason: "not-registered",
    });
  });
});
