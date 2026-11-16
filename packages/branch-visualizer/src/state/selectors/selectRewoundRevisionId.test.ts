// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it } from "vitest";

import { selectRewoundRevisionId } from "./selectRewoundRevisionId";

import type { RootState } from "../store";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

const makeBranch = (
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

const personalOffMain = makeBranch({
  id: "personal",
  category: "personal",
  stack: [{ branch: "main", revision: "fork-rev" }],
});

const createState = (overrides: {
  rewound?: boolean;
  currentBranchId?: string | null;
  currentRevision?: string | null;
  local?: LoreBranchListEntryEventData[];
  remote?: LoreBranchListEntryEventData[];
  archivedBranches?: Record<string, LoreBranchListEntryEventData>;
}): RootState =>
  ({
    branchesSlice: {
      list: {
        local: overrides.local ?? [makeBranch({ id: "main" })],
        remote: overrides.remote ?? [],
      },
      currentBranchId:
        "currentBranchId" in overrides ? overrides.currentBranchId : "main",
      archivedBranches: overrides.archivedBranches ?? {},
    },
    revisionsSlice: {
      rewound: overrides.rewound ?? true,
      currentRevision:
        "currentRevision" in overrides ? overrides.currentRevision : "rev-1",
    },
  }) as unknown as RootState;

describe("selectRewoundRevisionId", () => {
  it("returns null when not rewound", () => {
    expect(selectRewoundRevisionId(createState({ rewound: false }))).toBe(null);
  });

  it("returns the synced revision on a tracked branch", () => {
    expect(selectRewoundRevisionId(createState({}))).toBe("rev-1");
  });

  it("returns the tracked-branch fork revision on a personal branch", () => {
    const state = createState({
      currentBranchId: "personal",
      currentRevision: "backup-rev",
      local: [makeBranch({ id: "main" }), personalOffMain],
    });
    expect(selectRewoundRevisionId(state)).toBe("fork-rev");
  });

  it("finds a personal branch known only remotely", () => {
    const state = createState({
      currentBranchId: "personal",
      currentRevision: "backup-rev",
      local: [makeBranch({ id: "main" })],
      remote: [{ ...personalOffMain, location: LoreBranchLocation.REMOTE }],
    });
    expect(selectRewoundRevisionId(state)).toBe("fork-rev");
  });

  it("follows archived branches in the ancestry", () => {
    const state = createState({
      currentBranchId: "personal",
      currentRevision: "backup-rev",
      local: [personalOffMain],
      archivedBranches: { main: makeBranch({ id: "main", archived: true }) },
    });
    expect(selectRewoundRevisionId(state)).toBe("fork-rev");
  });

  it("returns null when rewound with no synced revision", () => {
    expect(
      selectRewoundRevisionId(createState({ currentRevision: null }))
    ).toBe(null);
  });
});
