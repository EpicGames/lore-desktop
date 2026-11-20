// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreRecoverOutOfViewPathsFromViewFile } from "./loreRecoverOutOfViewPathsFromViewFile";
import { addAlertBanner } from "../slices/alertBannersSlice";
import { setOutOfViewPaths } from "../slices/repositoriesSlice";

import type { FsNode } from "@shared/fs";

const treeSelectorMock = vi.fn();

vi.mock("../selectors/lastLoadedRepositoryFileTreeSelector", () => ({
  lastLoadedRepositoryFileTreeSelector: (...args: unknown[]) =>
    treeSelectorMock(...args),
}));

const REPOSITORY_PATH = "/repos/lore-view-dialog-test";

function makeFile(text: string) {
  return {
    repositoryPath: REPOSITORY_PATH,
    status: "read" as const,
    rules: text.split("\n").filter((line) => line.length > 0),
  };
}

const dir = (relativePath: string): FsNode => ({
  name: relativePath,
  relativePath,
  fullPath: `/repo/${relativePath}`,
  type: "directory",
});

describe("loreRecoverOutOfViewPathsFromViewFile", () => {
  let getActiveViewRulesMock: ReturnType<typeof vi.fn>;
  let originalApi: typeof window.api;
  let dispatch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    treeSelectorMock.mockReset();
    getActiveViewRulesMock = vi.fn();
    originalApi = window.api;
    window.api = {
      getActiveViewRules: getActiveViewRulesMock,
    } as unknown as typeof window.api;

    dispatch = vi.fn((action: unknown) => action);
  });

  afterEach(() => {
    window.api = originalApi;
  });

  const run = () =>
    loreRecoverOutOfViewPathsFromViewFile({
      repositoryPath: "/repos/lore-view-dialog-test",
    })(dispatch, () => undefined, undefined);

  // The thunk's own pending/fulfilled lifecycle actions always land on
  // dispatch; these tests only care whether the recovery action itself did.
  const didSeed = () =>
    dispatch.mock.calls.some((call) => setOutOfViewPaths.match(call[0]));

  it("seeds outOfViewPaths from .lore/view when it excludes real tree nodes", async () => {
    getActiveViewRulesMock.mockResolvedValue(
      makeFile("/Content\n/assets\n/docs")
    );
    treeSelectorMock.mockReturnValue([
      dir("Content"),
      dir("assets"),
      dir("docs"),
      dir("Engine"),
    ]);

    await run();

    expect(getActiveViewRulesMock).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(
      setOutOfViewPaths({
        repositoryPath: "/repos/lore-view-dialog-test",
        outOfViewPaths: ["Content", "assets", "docs"],
      })
    );
  });

  it.each([
    ["absent (Everything, no view)", { status: "absent" }],
    ["unreadable", { status: "unreadable" }],
    ["empty", { status: "read", rules: [] }],
  ])("does nothing when the view file is %s", async (_label, view) => {
    getActiveViewRulesMock.mockResolvedValue({
      repositoryPath: REPOSITORY_PATH,
      ...view,
    });

    await run();

    expect(treeSelectorMock).not.toHaveBeenCalled();
    expect(didSeed()).toBe(false);
  });

  it("ignores rules main read for a different repository", async () => {
    getActiveViewRulesMock.mockResolvedValue({
      ...makeFile("/Content"),
      repositoryPath: "/repos/other",
    });
    treeSelectorMock.mockReturnValue([dir("Content")]);

    await run();

    expect(didSeed()).toBe(false);
  });

  it("does nothing when the tree hasn't loaded yet", async () => {
    getActiveViewRulesMock.mockResolvedValue(makeFile("/Content"));
    treeSelectorMock.mockReturnValue([]);

    await run();

    expect(didSeed()).toBe(false);
  });

  it("seeds a plain exclude even for a folder sparse checkout already deleted, so it's absent from the loaded tree entirely", async () => {
    // computeOutOfViewPaths covers this directly; this just confirms the
    // thunk doesn't itself require a tree-node match before dispatching.
    getActiveViewRulesMock.mockResolvedValue(makeFile("/Content"));
    treeSelectorMock.mockReturnValue([dir("Engine")]);

    await run();

    expect(dispatch).toHaveBeenCalledWith(
      setOutOfViewPaths({
        repositoryPath: "/repos/lore-view-dialog-test",
        outOfViewPaths: ["Content"],
      })
    );
  });

  it("does nothing when the view file is Everything (no exclude rules at all)", async () => {
    getActiveViewRulesMock.mockResolvedValue(makeFile(""));
    treeSelectorMock.mockReturnValue([dir("Content"), dir("Engine")]);

    await run();

    expect(didSeed()).toBe(false);
  });

  // A CLI-written view with a reserved pattern character (e.g.
  // `/Engine/*`) must warn, not silently match the empty-view [].
  it("warns and does not seed outOfViewPaths when the view file has a reserved pattern character", async () => {
    getActiveViewRulesMock.mockResolvedValue(makeFile("/Engine/*"));
    treeSelectorMock.mockReturnValue([dir("Engine")]);

    await run();

    expect(treeSelectorMock).not.toHaveBeenCalled();
    expect(didSeed()).toBe(false);

    const warning = dispatch.mock.calls
      .map((call) => call[0])
      .find(addAlertBanner.match);
    expect(warning?.payload.status).toBe("warning");
    expect(warning?.payload.message).toContain("/Engine/*");
    expect(warning?.payload.id).toBe(
      `unsafe-view-file-${hashRepositoryPath("/repos/lore-view-dialog-test")}`
    );
  });

  it("dispatches the same alert id across repeated calls, so repeats collapse instead of stacking", async () => {
    getActiveViewRulesMock.mockResolvedValue(makeFile("/Engine/*"));
    treeSelectorMock.mockReturnValue([dir("Engine")]);

    await run();
    await run();

    const warnings = dispatch.mock.calls
      .map((call) => call[0])
      .filter(addAlertBanner.match);
    expect(warnings).toHaveLength(2);
    expect(warnings[0].payload.id).toBe(warnings[1].payload.id);
  });
});
