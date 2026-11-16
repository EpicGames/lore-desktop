// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Unit tests for the renderer-side workspace domain
// (src/renderer/src/plugins/domains/workspace.ts): the hasActiveView-backed
// data read, the inert viewChanged binding, and the requestView command.

import { requestWorkspaceView } from "@renderer/state/slices/workspaceViewRequestSlice";
import { describe, expect, it, vi } from "vitest";

import { workspace } from "../domains/workspace";

import type { RootState } from "../../state/store";
import type { RendererCommandHost } from "../domains/defineRendererDomain";
import type { CommandInvocationContext } from "@lore-vcs/desktop-plugins-sdk";

const REPO_HASH = "hash-1";

function buildState(
  outOfViewPaths: string[] | undefined,
  revision: string | null
): RootState {
  return {
    repositories: {
      lastLoadedRepositoryHash: REPO_HASH,
      list: {
        [REPO_HASH]: {
          id: "repo-1",
          repositoryPath: "/repos/fortnite",
          outOfViewPaths,
          statusRevision: revision ? { branch: "", revision } : undefined,
        },
      },
    },
  } as unknown as RootState;
}

function readView(state: RootState) {
  const selector = workspace.data["workspace.view"] as (state: RootState) => {
    kind: string;
    name: string | null;
    rules: string[];
    revision: string | null;
  };
  return selector(state);
}

describe("workspace domain", () => {
  it("reports the whole workspace with no revision when no repository is loaded", () => {
    const state = {
      repositories: { lastLoadedRepositoryHash: "", list: {} },
    } as unknown as RootState;
    expect(readView(state)).toEqual({
      kind: "whole",
      name: null,
      rules: [],
      revision: null,
    });
  });

  it("reports whole with the synced revision when nothing is excluded", () => {
    expect(readView(buildState([], "abc123"))).toEqual({
      kind: "whole",
      name: null,
      rules: [],
      revision: "abc123",
    });
  });

  it("reports custom when outOfViewPaths has an entry, still without a name or rules", () => {
    expect(readView(buildState(["weapons"], "abc123"))).toEqual({
      kind: "custom",
      name: null,
      rules: [],
      revision: "abc123",
    });
  });

  it("returns a stable reference when the input hasn't changed", () => {
    const state = buildState(["weapons"], "abc123");
    expect(readView(state)).toBe(readView(state));
  });

  it("never emits workspace.viewChanged — no trigger exists yet", () => {
    const binding = workspace.events["workspace.viewChanged"] as {
      handle(action: unknown): { payloads: unknown[] };
    };
    expect(binding.handle({ type: "anything" }).payloads).toEqual([]);
  });
});

describe("workspace.requestView", () => {
  type RequestView = (
    host: RendererCommandHost,
    args: { viewFile: string },
    ctx: CommandInvocationContext
  ) => void;

  const requestView = workspace.commands[
    "workspace.requestView"
  ] as RequestView;

  // requestView reads getState() to stamp the repository path, so a bare
  // `{}` state would throw — default to the loaded fixture.
  const makeHost = (
    state: RootState = buildState([], null)
  ): RendererCommandHost => ({
    dispatch: vi.fn(),
    getState: vi.fn(() => state),
  });

  it("dispatches requestWorkspaceView tagged with the calling plugin and current repository", () => {
    const host = makeHost();

    requestView(
      host,
      { viewFile: "weapons.view" },
      { signal: new AbortController().signal, caller: "@lore/branch-explorer" }
    );

    expect(host.dispatch).toHaveBeenCalledWith(
      requestWorkspaceView({
        pluginId: "@lore/branch-explorer",
        viewFile: "weapons.view",
        repositoryPath: "/repos/fortnite",
      })
    );
  });

  it("falls back to a placeholder id when the caller is unclaimed", () => {
    const host = makeHost();

    requestView(
      host,
      { viewFile: "weapons.view" },
      { signal: new AbortController().signal }
    );

    expect(host.dispatch).toHaveBeenCalledWith(
      requestWorkspaceView({
        pluginId: "unknown-plugin",
        viewFile: "weapons.view",
        repositoryPath: "/repos/fortnite",
      })
    );
  });

  // Rejected, not stamped undefined — it would go stale the instant the
  // load it was waiting on actually finished.
  it("throws without dispatching when no repository is loaded", () => {
    const host = makeHost({
      repositories: { lastLoadedRepositoryHash: "", list: {} },
    } as unknown as RootState);

    expect(() =>
      requestView(
        host,
        { viewFile: "weapons.view" },
        { signal: new AbortController().signal, caller: "plugin-a" }
      )
    ).toThrow(/loaded repository/);
    expect(host.dispatch).not.toHaveBeenCalled();
  });

  it("throws without dispatching when viewFile is missing", () => {
    const host = makeHost();

    expect(() =>
      requestView(
        host,
        { viewFile: "" },
        { signal: new AbortController().signal, caller: "plugin-a" }
      )
    ).toThrow(/non-empty/);
    expect(host.dispatch).not.toHaveBeenCalled();
  });

  it("throws without dispatching when viewFile is the wrong type", () => {
    const host = makeHost();

    expect(() =>
      requestView(
        host,
        { viewFile: 123 as unknown as string },
        { signal: new AbortController().signal, caller: "plugin-a" }
      )
    ).toThrow(/non-empty/);
    expect(host.dispatch).not.toHaveBeenCalled();
  });

  // None of these could ever resolve to a bare file name.
  it.each([
    ["a forward slash", "LoreViews/weapons.view"],
    ["a backslash", "LoreViews\\weapons.view"],
    ["a parent-directory segment", "../weapons.view"],
  ])("throws without dispatching when viewFile has %s", (_label, viewFile) => {
    const host = makeHost();

    expect(() =>
      requestView(
        host,
        { viewFile },
        { signal: new AbortController().signal, caller: "plugin-a" }
      )
    ).toThrow(/bare file name/);
    expect(host.dispatch).not.toHaveBeenCalled();
  });
});
