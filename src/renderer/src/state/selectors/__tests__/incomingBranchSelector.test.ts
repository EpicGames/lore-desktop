// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  incomingBranchAtRevisionSelector,
  incomingBranchSelector,
} from "../incomingBranchSelector";

import type { RootState } from "../../store";

const stateOf = (branches: object) =>
  ({
    branches: { mergingFromBranchName: "feature/src", ...branches },
  }) as unknown as RootState;

const entry = (name: string) => ({ id: name, name, latest: "rev-1234567890" });

describe("incomingBranchSelector", () => {
  it("prefers local, then remote", () => {
    const state = stateOf({
      list: {
        r1: {
          local: { a: entry("feature/src") },
          remote: { b: { ...entry("feature/src"), latest: "remote" } },
        },
      },
    });
    expect(incomingBranchSelector(state, "r1")?.latest).toBe("rev-1234567890");
  });

  it("incoming branch falls back to lookedUp", () => {
    const lookedUp = Object.assign(Object.create(null), {
      "feature/src": {
        id: "b-src",
        name: "feature/src",
        latest: "rev-9999999",
      },
    });
    const state = stateOf({
      list: { r1: { local: {}, remote: {} } },
      lookedUp: { r1: lookedUp },
    });
    expect(incomingBranchAtRevisionSelector(state, "r1")).toBe(
      "feature/src@rev-999"
    );
  });

  it("falls back to lookedUp when the repo has no listing", () => {
    const state = stateOf({
      list: {},
      lookedUp: {
        r1: Object.assign(Object.create(null), {
          "feature/src": entry("feature/src"),
        }),
      },
    });
    expect(incomingBranchSelector(state, "r1")?.name).toBe("feature/src");
  });

  it("ignores a recorded miss", () => {
    const state = stateOf({
      list: { r1: { local: {}, remote: {} } },
      lookedUp: {
        r1: Object.assign(Object.create(null), { "feature/src": null }),
      },
    });
    expect(incomingBranchSelector(state, "r1")).toBeNull();
  });
});
