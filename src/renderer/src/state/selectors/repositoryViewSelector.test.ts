// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import { describe, expect, it } from "vitest";

import { repositoryViewSelector } from "./repositoryViewSelector";

import type { RepositoryView } from "../slices/repositoryViewSlice";
import type { RootState } from "../store";

const VIEW_A: RepositoryView = {
  kind: "custom",
  name: null,
  rules: ["/Engine"],
};
const VIEW_B: RepositoryView = {
  kind: "named",
  name: "art.view",
  rules: ["/Content"],
};

function stateWith(entries: Record<string, RepositoryView>): RootState {
  return {
    repositoryView: { byRepositoryPath: entries },
  } as unknown as RootState;
}

describe("repositoryViewSelector", () => {
  it("returns undefined when no path is given", () => {
    const state = stateWith({});
    expect(repositoryViewSelector(state, undefined)).toBeUndefined();
  });

  it("returns undefined for a path with no recorded view", () => {
    const state = stateWith({});
    expect(repositoryViewSelector(state, "/repos/fortnite-a")).toBeUndefined();
  });

  it("resolves a recorded view by the path's hash", () => {
    const path = "/repos/fortnite-a";
    const state = stateWith({ [hashRepositoryPath(path)]: VIEW_A });

    expect(repositoryViewSelector(state, path)).toEqual(VIEW_A);
  });

  // The exact bug the reviewer flagged: two local clones of the same repo
  // share a repositoryId but must not share a recorded view, since
  // applying one in clone A must never leak into clone B. Both paths
  // below hash differently even though, in the real
  // app, lastLoadedRepositoryIdSelector would return the same id for both.
  it("keeps two local clones of the same repository independent", () => {
    const cloneAPath = "/repos/fortnite-clone-a";
    const cloneBPath = "/repos/fortnite-clone-b";
    const state = stateWith({
      [hashRepositoryPath(cloneAPath)]: VIEW_A,
      [hashRepositoryPath(cloneBPath)]: VIEW_B,
    });

    expect(repositoryViewSelector(state, cloneAPath)).toEqual(VIEW_A);
    expect(repositoryViewSelector(state, cloneBPath)).toEqual(VIEW_B);
  });

  it("returns undefined for clone B when only clone A has a recorded view", () => {
    const cloneAPath = "/repos/fortnite-clone-a";
    const cloneBPath = "/repos/fortnite-clone-b";
    const state = stateWith({
      [hashRepositoryPath(cloneAPath)]: VIEW_A,
    });

    expect(repositoryViewSelector(state, cloneBPath)).toBeUndefined();
  });
});
