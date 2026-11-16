// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { selectKnownPersonalNamespaces } from "../personalNamespacesSelector";

import type { SliceRepository } from "../../slices/repositoriesSlice";
import type { RootState } from "../../store";

function makeState(
  currentUserOrgName: string | null,
  repos: Array<Partial<SliceRepository>>
): RootState {
  const list: Record<string, SliceRepository> = {};
  repos.forEach((r, i) => {
    list[r.id ?? `repo-${i}`] = r as unknown as SliceRepository;
  });
  return {
    repositories: { list, currentUserOrgName },
  } as unknown as RootState;
}

describe("selectKnownPersonalNamespaces", () => {
  it("is empty when there is no current user", () => {
    const state = makeState(null, [
      { id: "a", orgName: "alice", creatorUsername: "alice" },
    ]);
    expect(selectKnownPersonalNamespaces(state)).toEqual(new Set());
  });

  it("includes only the current user's namespace", () => {
    const state = makeState("alice", [
      { id: "a", orgName: "alice", creatorUsername: "alice" },
      { id: "j", orgName: "jane.doe", creatorUsername: "jane.doe" },
      { id: "t", orgName: "RenderTeam", creatorUsername: "alice" },
    ]);
    expect(selectKnownPersonalNamespaces(state)).toEqual(new Set(["alice"]));
  });

  it("dedupes multiple repos in the current user's namespace", () => {
    const state = makeState("alice", [
      { id: "a1", orgName: "alice", creatorUsername: "alice" },
      { id: "a2", orgName: "alice", creatorUsername: "alice" },
    ]);
    expect(selectKnownPersonalNamespaces(state)).toEqual(new Set(["alice"]));
  });

  it("is empty when no repo matches the current user's namespace", () => {
    const state = makeState("alice", [
      { id: "j", orgName: "jane.doe", creatorUsername: "jane.doe" },
    ]);
    expect(selectKnownPersonalNamespaces(state)).toEqual(new Set());
  });
});
