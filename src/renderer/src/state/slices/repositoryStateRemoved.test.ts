// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import archivedBranchesReducer from "./archivedBranchesSlice";
import branchesReducer, {
  initialState as branchesInitialState,
} from "./branchesSlice";
import submitFlowReducer, {
  initialState as submitFlowInitialState,
} from "./submitFlowSlice";
import usersReducer from "./usersSlice";
import { repositoryStateRemoved } from "../actions/repositoryState";

const removed = repositoryStateRemoved({ repositoryId: "repo-1" });
const both = <T>(value: T) => ({ "repo-1": value, "repo-2": value });

describe("repositoryStateRemoved", () => {
  it("drops the repository from users, branches and archived branches", () => {
    const users = usersReducer({ list: both({}) }, removed);
    const archived = archivedBranchesReducer({ list: both({}) }, removed);
    const branches = branchesReducer(
      {
        ...branchesInitialState,
        list: both({ local: {}, remote: {}, isListingBranches: false }),
      },
      removed
    );

    expect(Object.keys(users.list)).toEqual(["repo-2"]);
    expect(Object.keys(archived.list)).toEqual(["repo-2"]);
    expect(Object.keys(branches.list)).toEqual(["repo-2"]);
  });

  it("drops the repository's in-flight branch archives", () => {
    const branches = branchesReducer(
      {
        ...branchesInitialState,
        archivingBranches: both({
          feature: { requestId: "req", status: "pending" },
        }),
      },
      removed
    );

    expect(Object.keys(branches.archivingBranches ?? {})).toEqual(["repo-2"]);
  });

  it("drops every per-repository map in the submit flow", () => {
    const perRepository = Object.fromEntries(
      Object.entries(submitFlowInitialState)
        .filter(
          ([, value]) =>
            typeof value === "object" && value !== null && !Array.isArray(value)
        )
        .map(([key]) => [key, both({})])
    );
    const state = submitFlowReducer(
      { ...submitFlowInitialState, ...perRepository },
      removed
    );

    for (const key of Object.keys(perRepository)) {
      expect(
        Object.keys(state[key as keyof typeof state] as object),
        key
      ).toEqual(["repo-2"]);
    }
  });
});
