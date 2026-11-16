// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { extractMockDataFromDump, generateTestFromDump } from "./replayDump";

import type { IDebugDump } from "./createDebugDump";

const dumpWith = (redux: unknown, props: Record<string, unknown> = {}) =>
  ({ redux, props }) as unknown as IDebugDump;

const branch = (id: string, name: string, location: number) => ({
  id,
  name,
  location,
  category: "",
  latest: "",
  stack: [],
  creator: "u1",
  created: 1,
  isCurrent: false,
});

describe("extractMockDataFromDump", () => {
  it("counts a branch present both locally and remotely once", () => {
    const data = extractMockDataFromDump(
      dumpWith({
        branchesSlice: {
          list: {
            local: [branch("main", "main", 0), branch("feature", "feature", 0)],
            remote: [branch("main", "main", 1)],
          },
        },
      })
    );

    expect(data.branches.map((b) => (b as { id: string }).id)).toEqual([
      "main",
      "feature",
    ]);
  });

  it("reads the revision and branch slices by their slice names", () => {
    const data = extractMockDataFromDump(
      dumpWith({
        branchesSlice: { list: { local: [branch("main", "main", 0)] } },
        revisionsSlice: {
          list: {
            local: { main: { r1: { revision: "r1" }, r2: { revision: "r2" } } },
            remote: { main: { r3: { revision: "r3" } } },
          },
        },
        usersSlice: { list: { u1: { name: "Someone" } }, currentUserId: "u1" },
      })
    );

    expect(data.branches).toHaveLength(1);
    expect(data.revisions).toHaveLength(3);
    expect(data.currentUser).toEqual({ name: "Someone", id: "u1" });
  });

  it("returns no current user when the id does not resolve", () => {
    const data = extractMockDataFromDump(
      dumpWith({ usersSlice: { list: {}, currentUserId: "missing" } })
    );

    expect(data.currentUser).toBeNull();
  });

  it("carries the recorded reuseLanes flag", () => {
    expect(
      extractMockDataFromDump(dumpWith({}, { reuseLanes: true })).reuseLanes
    ).toBe(true);
  });

  it("treats a dump that predates the flag as lanes not reused", () => {
    expect(extractMockDataFromDump(dumpWith({})).reuseLanes).toBe(false);
  });
});

describe("generateTestFromDump", () => {
  it("replays the layout with the recorded reuseLanes flag", () => {
    const dump = {
      ...dumpWith({}, { reuseLanes: true }),
      meta: { timestamp: "t" },
      diagnostics: { warnings: [] },
    } as unknown as IDebugDump;

    expect(generateTestFromDump(dump, "case")).toContain(
      "{ reuseLanes: true }"
    );
  });
});
