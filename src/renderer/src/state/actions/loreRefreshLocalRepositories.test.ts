// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreRefreshLocalRepositories } from "./loreRefreshLocalRepositories";
import { setRepositoriesMissing } from "../slices/repositoriesSlice";

import type { SliceRepository } from "../slices/repositoriesSlice";
import type { RootState } from "../store";
import type { UnknownAction } from "@reduxjs/toolkit";

const repoAt = (path: string, extra: Partial<SliceRepository> = {}) =>
  ({
    id: `id-${path}`,
    repositoryPath: path,
    repositoryName: path,
    ...extra,
  }) as SliceRepository;

const checkRepositoryExists = vi.fn((_path: string) => Promise.resolve(true));
(window as unknown as { api: unknown }).api = { checkRepositoryExists };

const run = async (list: Record<string, SliceRepository | undefined>) => {
  const dispatched: UnknownAction[] = [];
  const dispatch = (action: UnknownAction) => {
    dispatched.push(action);
    return action;
  };
  const getState = () => ({ repositories: { list } }) as RootState;
  await loreRefreshLocalRepositories()(dispatch as never, getState, undefined);
  return dispatched.filter(setRepositoriesMissing.match);
};

beforeEach(() => {
  checkRepositoryExists.mockReset();
  checkRepositoryExists.mockResolvedValue(true);
});

describe("loreRefreshLocalRepositories", () => {
  it("marks entries whose folder is gone instead of removing them", async () => {
    checkRepositoryExists.mockImplementation((path) =>
      Promise.resolve(path !== "/repos/renamed")
    );

    const actions = await run({
      [hashRepositoryPath("/repos/kept")]: repoAt("/repos/kept"),
      [hashRepositoryPath("/repos/renamed")]: repoAt("/repos/renamed"),
    });

    expect(actions).toEqual([
      setRepositoriesMissing({
        missingKeys: [hashRepositoryPath("/repos/renamed")],
        foundKeys: [],
      }),
    ]);
  });

  it("unflags a previously-missing entry whose folder reappeared", async () => {
    const actions = await run({
      [hashRepositoryPath("/repos/back")]: repoAt("/repos/back", {
        isMissing: true,
      }),
    });

    expect(actions).toEqual([
      setRepositoriesMissing({
        missingKeys: [],
        foundKeys: [hashRepositoryPath("/repos/back")],
      }),
    ]);
  });

  it("dispatches nothing when no flag changes", async () => {
    checkRepositoryExists.mockImplementation((path) =>
      Promise.resolve(path !== "/repos/still-gone")
    );

    const actions = await run({
      [hashRepositoryPath("/repos/ok")]: repoAt("/repos/ok"),
      [hashRepositoryPath("/repos/still-gone")]: repoAt("/repos/still-gone", {
        isMissing: true,
      }),
    });

    expect(actions).toEqual([]);
  });

  it("skips entries without a local path instead of flagging them", async () => {
    const actions = await run({
      "remote-only": repoAt("", { id: "remote-only" }),
    });

    expect(checkRepositoryExists).not.toHaveBeenCalled();
    expect(actions).toEqual([]);
  });
});
