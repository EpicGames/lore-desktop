// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it } from "vitest";

import { findTrackedBranchForkRevision } from "./findTrackedBranchForkRevision";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const makeEntry = (
  overrides: Partial<LoreBranchListEntryEventData> & { id: string }
): LoreBranchListEntryEventData => ({
  location: LoreBranchLocation.LOCAL,
  name: overrides.id,
  category: "default",
  latest: "",
  stack: [],
  creator: "u",
  created: 1,
  isCurrent: false,
  archived: false,
  ...overrides,
});

const makeLookup =
  (entries: Record<string, LoreBranchListEntryEventData | undefined>) =>
  (id: string) =>
    entries[id];

describe("findTrackedBranchForkRevision", () => {
  it("returns undefined when the current branch is not personal", () => {
    const lookup = makeLookup({
      dev: makeEntry({ id: "dev", category: "default" }),
    });

    expect(findTrackedBranchForkRevision("dev", lookup)).toBeUndefined();
  });

  it("returns the fork revision on the tracked branch for a personal branch", () => {
    const lookup = makeLookup({
      "dev-user": makeEntry({
        id: "dev-user",
        category: "personal",
        stack: [{ branch: "dev", revision: "rewound-rev" }],
      }),
      dev: makeEntry({ id: "dev", category: "default" }),
    });

    expect(findTrackedBranchForkRevision("dev-user", lookup)).toBe(
      "rewound-rev"
    );
  });

  it("returns the tracked-branch fork revision through a chain of personal branches", () => {
    const lookup = makeLookup({
      "dev-user-2": makeEntry({
        id: "dev-user-2",
        category: "personal",
        stack: [{ branch: "dev-user", revision: "personal-rev" }],
      }),
      "dev-user": makeEntry({
        id: "dev-user",
        category: "personal",
        stack: [{ branch: "dev", revision: "rewound-rev" }],
      }),
      dev: makeEntry({ id: "dev", category: "default" }),
    });

    expect(findTrackedBranchForkRevision("dev-user-2", lookup)).toBe(
      "rewound-rev"
    );
  });

  it("returns undefined when currentBranchId is null", () => {
    expect(
      findTrackedBranchForkRevision(null, () => undefined)
    ).toBeUndefined();
  });

  it("returns undefined when the current branch has no entry", () => {
    expect(
      findTrackedBranchForkRevision("missing", () => undefined)
    ).toBeUndefined();
  });

  it("returns undefined when the tracked ancestor is missing from the lookup", () => {
    const lookup = makeLookup({
      "dev-user": makeEntry({
        id: "dev-user",
        category: "personal",
        stack: [{ branch: "dev", revision: "rewound-rev" }],
      }),
    });

    expect(findTrackedBranchForkRevision("dev-user", lookup)).toBeUndefined();
  });

  it("returns undefined when a personal branch has no stack entry", () => {
    const lookup = makeLookup({
      orphan: makeEntry({ id: "orphan", category: "personal", stack: [] }),
    });

    expect(findTrackedBranchForkRevision("orphan", lookup)).toBeUndefined();
  });

  it("terminates when the personal branch chain contains a cycle", () => {
    const lookup = makeLookup({
      a: makeEntry({
        id: "a",
        category: "personal",
        stack: [{ branch: "b", revision: "rev-b" }],
      }),
      b: makeEntry({
        id: "b",
        category: "personal",
        stack: [{ branch: "a", revision: "rev-a" }],
      }),
    });

    expect(findTrackedBranchForkRevision("a", lookup)).toBeUndefined();
  });
});
