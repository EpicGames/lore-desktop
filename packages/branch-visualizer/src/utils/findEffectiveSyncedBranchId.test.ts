// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it } from "vitest";

import { findEffectiveSyncedBranchId } from "./findEffectiveSyncedBranchId";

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

describe("findEffectiveSyncedBranchId", () => {
  it("returns null when currentBranchId is null", () => {
    expect(findEffectiveSyncedBranchId(null, () => undefined)).toBe(null);
  });

  it("returns the current branch id when its entry is non-personal", () => {
    const lookup = makeLookup({
      "branch-1": makeEntry({ id: "branch-1", category: "default" }),
    });
    expect(findEffectiveSyncedBranchId("branch-1", lookup)).toBe("branch-1");
  });

  it("returns null when the current branch id has no entry in the lookup", () => {
    expect(findEffectiveSyncedBranchId("missing", () => undefined)).toBe(null);
  });

  it("walks to the first non-personal ancestor when current is personal", () => {
    const lookup = makeLookup({
      personal: makeEntry({
        id: "personal",
        category: "personal",
        stack: [{ branch: "tracked", revision: "tracked-rev" }],
      }),
      tracked: makeEntry({ id: "tracked", category: "default" }),
    });
    expect(findEffectiveSyncedBranchId("personal", lookup)).toBe("tracked");
  });

  it("recurses through nested personal ancestors", () => {
    const lookup = makeLookup({
      "personal-leaf": makeEntry({
        id: "personal-leaf",
        category: "personal",
        stack: [{ branch: "personal-mid", revision: "mid-rev" }],
      }),
      "personal-mid": makeEntry({
        id: "personal-mid",
        category: "personal",
        stack: [{ branch: "tracked", revision: "tracked-rev" }],
      }),
      tracked: makeEntry({ id: "tracked", category: "default" }),
    });
    expect(findEffectiveSyncedBranchId("personal-leaf", lookup)).toBe(
      "tracked"
    );
  });

  it("returns null when a personal chain dead-ends without a non-personal ancestor", () => {
    const lookup = makeLookup({
      "personal-leaf": makeEntry({
        id: "personal-leaf",
        category: "personal",
        stack: [{ branch: "personal-mid", revision: "mid-rev" }],
      }),
      "personal-mid": makeEntry({
        id: "personal-mid",
        category: "personal",
        stack: [{ branch: "missing", revision: "missing-rev" }],
      }),
    });
    expect(findEffectiveSyncedBranchId("personal-leaf", lookup)).toBe(null);
  });

  it("guards against cycles in malformed data", () => {
    const lookup = makeLookup({
      a: makeEntry({
        id: "a",
        category: "personal",
        stack: [{ branch: "b", revision: "b-rev" }],
      }),
      b: makeEntry({
        id: "b",
        category: "personal",
        stack: [{ branch: "a", revision: "a-rev" }],
      }),
    });
    expect(findEffectiveSyncedBranchId("a", lookup)).toBe(null);
  });
});
