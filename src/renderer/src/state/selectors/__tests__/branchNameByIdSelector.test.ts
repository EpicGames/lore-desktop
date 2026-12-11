// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { branchNameByIdSelector } from "../branchNameByIdSelector";

import type { RootState } from "../../store";

vi.mock("../lastLoadedRepositorySelector", () => ({
  lastLoadedRepositoryIdSelector: () => "repo",
}));

const stateWith = (local: object, remote: object) =>
  ({ branches: { list: { repo: { local, remote } } } }) as unknown as RootState;

describe("branchNameByIdSelector", () => {
  it("prefers the local name over the remote name", () => {
    const state = stateWith(
      { b1: { id: "b1", name: "local-name" } },
      { b1: { id: "b1", name: "remote-name" } }
    );
    expect(branchNameByIdSelector(state, "b1")).toBe("local-name");
  });

  it("falls back to the remote name", () => {
    const state = stateWith({}, { b1: { id: "b1", name: "remote-name" } });
    expect(branchNameByIdSelector(state, "b1")).toBe("remote-name");
  });

  it("returns undefined for unknown or missing ids", () => {
    const state = stateWith({}, {});
    expect(branchNameByIdSelector(state, "b1")).toBeUndefined();
    expect(branchNameByIdSelector(state, undefined)).toBeUndefined();
  });
});
