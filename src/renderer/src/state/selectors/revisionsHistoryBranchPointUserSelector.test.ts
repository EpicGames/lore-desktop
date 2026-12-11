// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { revisionsHistoryBranchPointUserSelector } from "./revisionsHistoryBranchPointUserSelector";

import type { RootState } from "../store";

vi.mock("./lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: (state: { repo: unknown }) => state.repo,
}));

vi.mock("./revisionsHistorySelectedBranchIdSelector", () => ({
  revisionsHistorySelectedBranchIdSelector: (state: { selected: unknown }) =>
    state.selected,
}));

const stateOf = (
  list: Record<string, unknown>,
  users: Record<string, unknown>
) =>
  ({
    repo: { id: "repo" },
    selected: "b1",
    branches: { list },
    users: { list: users },
  }) as unknown as RootState;

const branchList = (extra: Record<string, unknown> = {}) => ({
  repo: {
    local: { b1: { id: "b1", creator: "u1" }, ...extra },
    remote: {},
  },
});

describe("revisionsHistoryBranchPointUserSelector", () => {
  it("returns the creator with the resolved username", () => {
    const state = stateOf(branchList(), { repo: { u1: { name: "Ada" } } });

    expect(revisionsHistoryBranchPointUserSelector(state)).toEqual({
      userId: "u1",
      username: "Ada",
    });
  });

  it("stays referentially stable across unrelated branch streaming updates", () => {
    const users = { repo: { u1: { name: "Ada" } } };
    const first = revisionsHistoryBranchPointUserSelector(
      stateOf(branchList(), users)
    );

    const streamed = revisionsHistoryBranchPointUserSelector(
      stateOf(branchList({ b2: { id: "b2", creator: "u2" } }), {
        repo: { u1: { name: "Ada" }, u2: { name: "Bo" } },
      })
    );

    expect(streamed).toBe(first);
  });

  it("returns a new value when the rendered username changes", () => {
    const first = revisionsHistoryBranchPointUserSelector(
      stateOf(branchList(), {})
    );
    const resolved = revisionsHistoryBranchPointUserSelector(
      stateOf(branchList(), { repo: { u1: { name: "Ada" } } })
    );

    expect(first).toEqual({ userId: "u1", username: undefined });
    expect(resolved).toEqual({ userId: "u1", username: "Ada" });
  });

  it("returns a new value when the selected branch's creator changes", () => {
    const users = { repo: { u1: { name: "Ada" }, u2: { name: "Bo" } } };
    const first = revisionsHistoryBranchPointUserSelector(
      stateOf(branchList(), users)
    );
    const changed = revisionsHistoryBranchPointUserSelector(
      stateOf(
        { repo: { local: { b1: { id: "b1", creator: "u2" } }, remote: {} } },
        users
      )
    );

    expect(first).toEqual({ userId: "u1", username: "Ada" });
    expect(changed).toEqual({ userId: "u2", username: "Bo" });
    expect(changed).not.toBe(first);
  });

  it("returns a stable empty value when the branch has no creator", () => {
    const a = revisionsHistoryBranchPointUserSelector(
      stateOf({ repo: { local: { b1: { id: "b1" } } } }, {})
    );
    const b = revisionsHistoryBranchPointUserSelector(stateOf({}, {}));

    expect(a).toEqual({});
    expect(b).toBe(a);
  });
});
