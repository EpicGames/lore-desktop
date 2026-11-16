// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { sliceTester } from "@renderer/utils/sliceTester";

import reducer, {
  initialState,
  initStore,
  setLastUsedRepositoryLocation,
  setMigrationVersion,
  setShowOrgAndPersonalSections,
} from "./globalSlice";

describe("globalSlice", () => {
  const test = sliceTester(reducer);

  it("should set storeInitialized = true when initStore is dispatched", () => {
    test(initialState, initStore(), {
      ...initialState,
      storeInitialized: true,
    });
  });

  it("should update migrationVersion when setMigrationVersion is dispatched", () => {
    test(initialState, setMigrationVersion(3), {
      ...initialState,
      migrationVersion: 3,
    });
  });

  it("should update lastUsedRepositoryLocation when setLastUsedRepositoryLocation is dispatched", () => {
    test(initialState, setLastUsedRepositoryLocation("/Users/me/repos"), {
      ...initialState,
      lastUsedRepositoryLocation: "/Users/me/repos",
    });
  });

  it("defaults showOrgAndPersonalSections to false", () => {
    expect(initialState.showOrgAndPersonalSections).toBe(false);
  });

  it("toggles showOrgAndPersonalSections when setShowOrgAndPersonalSections is dispatched", () => {
    test(initialState, setShowOrgAndPersonalSections(true), {
      ...initialState,
      showOrgAndPersonalSections: true,
    });
  });
});
