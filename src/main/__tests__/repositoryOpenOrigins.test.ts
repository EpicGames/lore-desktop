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
const handlers = createRepositoryOpenHandlers(openRepository);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});
beforeEach(() => {
  admitRepository.mockReset();
  openRepository.mockReset();
});

describe("createRepositoryOpenHandlers", () => {
  it("registers a menu Open pick that is a repository, before opening it", () => {
    openRepository.mockImplementation(() => {
      expect(admitRepository).toHaveBeenCalledWith(repo, "menu-open");
    });
    handlers.openFromMenuDialog(repo);
    expect(openRepository).toHaveBeenCalledWith(repo);
  });

  it("opens a menu Open pick without a repository marker, unregistered", () => {
    handlers.openFromMenuDialog(plainFolder);
    expect(admitRepository).not.toHaveBeenCalled();
    expect(openRepository).toHaveBeenCalledWith(plainFolder);
  });

  it("registers a second instance's repository before opening it", () => {
    handlers.openFromSecondInstance(repo);
    expect(admitRepository).toHaveBeenCalledWith(repo, "second-instance");
    expect(openRepository).toHaveBeenCalledWith(repo);
  });

  it("does not register a second instance's path without a marker", () => {
    handlers.openFromSecondInstance(plainFolder);
    expect(admitRepository).not.toHaveBeenCalled();
    expect(openRepository).toHaveBeenCalledWith(plainFolder);
  });

  it("opens an empty second-instance request without registering", () => {
    handlers.openFromSecondInstance("");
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
  it("registers a repository the user launched the app with", () => {
    admitCommandLineRepository(repo, false);
    expect(admitRepository).toHaveBeenCalledWith(repo, "cli");
  });

  it("does not register a launch path without a repository marker", () => {
    admitCommandLineRepository(plainFolder, false);
    expect(admitRepository).not.toHaveBeenCalled();
  });

  it("does not register in an instance spawned by Open Recent", () => {
    admitCommandLineRepository(repo, true);
    expect(admitRepository).not.toHaveBeenCalled();
  });

  it("ignores a launch without a path", () => {
    admitCommandLineRepository("", false);
    expect(admitRepository).not.toHaveBeenCalled();
  });
});
