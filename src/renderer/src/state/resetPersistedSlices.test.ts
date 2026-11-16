// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { combineReducers } from "@reduxjs/toolkit";
import { describe, expect, it } from "vitest";

import { resetPersistedSlices } from "./resetPersistedSlices";
import authReducer from "./slices/authSlice";
import branchesReducer from "./slices/branchesSlice";
import globalReducer from "./slices/globalSlice";
import pendingViewApplyReducer from "./slices/pendingViewApplySlice";
import repositoriesReducer from "./slices/repositoriesSlice";
import repositoryViewReducer from "./slices/repositoryViewSlice";
import revisionsReducer from "./slices/revisionsSlice";
import serversReducer from "./slices/serversSlice";
import usersReducer from "./slices/usersSlice";

import type { RootState } from "./store";

const PERSISTED_KEYS = [
  "global",
  "auth",
  "branches",
  "users",
  "servers",
  "repositories",
  "revisions",
  "repositoryView",
  "pendingViewApply",
];

// The real persisted slices, plus stand-ins for two that are not persisted.
const combined = combineReducers({
  global: globalReducer,
  auth: authReducer,
  branches: branchesReducer,
  users: usersReducer,
  servers: serversReducer,
  repositories: repositoriesReducer,
  revisions: revisionsReducer,
  repositoryView: repositoryViewReducer,
  pendingViewApply: pendingViewApplyReducer,
  router: (state = { location: { hash: "#/" } }) => state,
  clone: (state = { busy: false }) => state,
});

const defaults = combined(undefined, { type: "@@INIT" });

const live = {
  ...defaults,
  global: { ...defaults.global, migrationVersion: 99, storeInitialized: true },
  auth: { list: { remote: "token" } },
  router: { location: { hash: "#/repositories/local" } },
  clone: { busy: true },
};

const reset = resetPersistedSlices(
  live as unknown as RootState,
  defaults as unknown as RootState
) as unknown as Record<string, unknown>;

describe("resetPersistedSlices", () => {
  it.each(PERSISTED_KEYS)("resets the persisted %s slice", (key) => {
    expect(reset[key]).toBe(defaults[key as keyof typeof defaults]);
  });

  it("keeps the router and other live slices", () => {
    expect(reset.router).toBe(live.router);
    expect(reset.clone).toBe(live.clone);
  });

  it("adds and drops no slices", () => {
    expect(Object.keys(reset).sort()).toEqual(Object.keys(live).sort());
  });
});
