// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useRepositoriesFilter } from "../repositoriesShared";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

function repo(over: Partial<SliceRepository>): SliceRepository {
  return {
    id: over.id ?? "id",
    repositoryName: over.repositoryName ?? "repo",
    orgName: over.orgName ?? null,
    serverUrl: over.serverUrl ?? null,
    ...over,
  } as SliceRepository;
}

const repos: SliceRepository[] = [
  repo({ id: "local", isLocalOnly: true }),
  repo({ id: "mine", orgName: "alice" }),
  repo({ id: "acme", orgName: "Acme" }),
];

describe("useRepositoriesFilter: personal filter", () => {
  it("includes local-only repos and the current user's org", () => {
    const { result } = renderHook(() => useRepositoriesFilter(repos, "alice"));

    act(() => result.current.setSelectedFilter("personal"));

    expect(result.current.filteredRepos.map((r) => r.id)).toEqual([
      "local",
      "mine",
    ]);
  });

  it("still includes local-only repos when the user's org is unknown", () => {
    const { result } = renderHook(() => useRepositoriesFilter(repos, null));

    act(() => result.current.setSelectedFilter("personal"));

    expect(result.current.filteredRepos.map((r) => r.id)).toEqual(["local"]);
  });

  it("filters by a named org without pulling in local-only repos", () => {
    const { result } = renderHook(() => useRepositoriesFilter(repos, "alice"));

    act(() => result.current.setSelectedFilter({ orgName: "Acme" }));

    expect(result.current.filteredRepos.map((r) => r.id)).toEqual(["acme"]);
  });

  it("does not include other users' repos under the current user's Personal view", () => {
    const reposWithCreator: SliceRepository[] = [
      repo({
        id: "jane-personal",
        orgName: "jane.doe",
        creatorUsername: "jane.doe",
      }),
      repo({
        id: "jane-team",
        orgName: "RenderTeam",
        creatorUsername: "jane.doe",
      }),
    ];
    const { result } = renderHook(() =>
      useRepositoriesFilter(reposWithCreator, "alice")
    );

    act(() => result.current.setSelectedFilter("personal"));

    expect(result.current.filteredRepos).toHaveLength(0);
  });

  it("includes the current user's own-namespace repos under Personal", () => {
    const aliceRepos: SliceRepository[] = [
      repo({ id: "alice-repo", orgName: "alice" }),
      repo({ id: "other-repo", orgName: "OtherOrg" }),
    ];
    const { result } = renderHook(() =>
      useRepositoriesFilter(aliceRepos, "alice")
    );

    act(() => result.current.setSelectedFilter("personal"));

    expect(result.current.filteredRepos.map((r) => r.id)).toEqual([
      "alice-repo",
    ]);
  });

  it("excludes a local-only repo whose creator is a different user", () => {
    const reposWithLocalOther: SliceRepository[] = [
      repo({ id: "local-alice", isLocalOnly: true, creatorUsername: "alice" }),
      repo({ id: "local-other", isLocalOnly: true, creatorUsername: "bob" }),
      repo({ id: "local-anon", isLocalOnly: true }),
    ];
    const { result } = renderHook(() =>
      useRepositoriesFilter(reposWithLocalOther, "alice")
    );

    act(() => result.current.setSelectedFilter("personal"));

    // local-alice and local-anon belong to (or are assumed to belong to) alice;
    // local-other belongs to bob and must be excluded.
    expect(result.current.filteredRepos.map((r) => r.id)).toEqual([
      "local-alice",
      "local-anon",
    ]);
  });
});
