// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  admitCommandLineRepository,
  createRepositoryOpenHandlers,
} from "../repositoryOpenOrigins";
import { evictVerifiedRoot } from "../utils/repositoryRoot";

const { admitRepository } = vi.hoisted(() => ({
  admitRepository: vi.fn(),
}));

vi.mock("../fs/repositoryRegistry", () => ({ admitRepository }));

const root = mkdtempSync(path.join(tmpdir(), "open-origins-"));
const repo = path.join(root, "repo");
const plainFolder = path.join(root, "plain");
mkdirSync(path.join(repo, ".lore"), { recursive: true });
mkdirSync(plainFolder);

const openRepository = vi.fn();
const isRepository = vi.fn(async (_p: string) => false);
const handlers = createRepositoryOpenHandlers(openRepository, isRepository);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});
beforeEach(() => {
  admitRepository.mockReset();
  openRepository.mockReset();
  isRepository.mockReset();
  isRepository.mockResolvedValue(false);
  // plainFolder is shared across tests; without this, one test's SDK "yes"
  // would leave it cached as verified for the next test's SDK "no".
  evictVerifiedRoot(plainFolder);
});

describe("createRepositoryOpenHandlers", () => {
  it("registers a menu Open pick that is a repository, without delaying the open", async () => {
    handlers.openFromMenuDialog(repo);
    expect(openRepository).toHaveBeenCalledWith(repo);

    await vi.waitFor(() =>
      expect(admitRepository).toHaveBeenCalledWith(repo, "menu-open")
    );
  });

  it("opens a menu Open pick without a marker, registering once the SDK confirms it", async () => {
    isRepository.mockResolvedValue(true);
    handlers.openFromMenuDialog(plainFolder);
    expect(openRepository).toHaveBeenCalledWith(plainFolder);

    await vi.waitFor(() =>
      expect(admitRepository).toHaveBeenCalledWith(plainFolder, "menu-open")
    );
  });

  it("opens a menu Open pick the SDK also rejects, unregistered", async () => {
    handlers.openFromMenuDialog(plainFolder);
    await vi.waitFor(() => expect(isRepository).toHaveBeenCalled());
    expect(admitRepository).not.toHaveBeenCalled();
    expect(openRepository).toHaveBeenCalledWith(plainFolder);
  });

  it("registers a second instance's repository without delaying the open", async () => {
    handlers.openFromSecondInstance(repo);
    expect(openRepository).toHaveBeenCalledWith(repo);

    await vi.waitFor(() =>
      expect(admitRepository).toHaveBeenCalledWith(repo, "second-instance")
    );
  });

  it("does not register a second instance's path the SDK also rejects", async () => {
    handlers.openFromSecondInstance(plainFolder);
    await vi.waitFor(() => expect(isRepository).toHaveBeenCalled());
    expect(admitRepository).not.toHaveBeenCalled();
    expect(openRepository).toHaveBeenCalledWith(plainFolder);
  });

  it("opens an empty second-instance request without registering", () => {
    handlers.openFromSecondInstance("");
    expect(isRepository).not.toHaveBeenCalled();
    expect(admitRepository).not.toHaveBeenCalled();
    expect(openRepository).toHaveBeenCalledWith("");
  });

  it("opens a recent project without registering it", () => {
    handlers.openRecent(repo);
    expect(admitRepository).not.toHaveBeenCalled();
    expect(openRepository).toHaveBeenCalledWith(repo);
  });
});

describe("admitCommandLineRepository", () => {
  it("registers a repository the user launched the app with", async () => {
    admitCommandLineRepository(repo, false, isRepository);

    await vi.waitFor(() =>
      expect(admitRepository).toHaveBeenCalledWith(repo, "cli")
    );
  });

  it("registers a launch path without a marker once the SDK confirms it", async () => {
    isRepository.mockResolvedValue(true);
    admitCommandLineRepository(plainFolder, false, isRepository);

    await vi.waitFor(() =>
      expect(admitRepository).toHaveBeenCalledWith(plainFolder, "cli")
    );
  });

  it("does not register a launch path the SDK also rejects", async () => {
    admitCommandLineRepository(plainFolder, false, isRepository);
    await vi.waitFor(() => expect(isRepository).toHaveBeenCalled());
    expect(admitRepository).not.toHaveBeenCalled();
  });

  it("does not register in an instance spawned by Open Recent", () => {
    admitCommandLineRepository(repo, true, isRepository);
    expect(isRepository).not.toHaveBeenCalled();
    expect(admitRepository).not.toHaveBeenCalled();
  });

  it("ignores a launch without a path", () => {
    admitCommandLineRepository("", false, isRepository);
    expect(isRepository).not.toHaveBeenCalled();
    expect(admitRepository).not.toHaveBeenCalled();
  });
});
