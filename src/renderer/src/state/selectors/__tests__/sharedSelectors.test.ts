// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { shardBranchRevisions } from "@renderer/state/slices/revisionShards";
import { describe, expect, it } from "vitest";

import { archivedBranchesSelector } from "../archivedBranchesSelector";
import { currentRevisionSelector } from "../currentRevisionSelector";
import {
  lastLoadedRepositoryBranchesSelector,
  lastLoadedRepositoryBranchListNeedsRefetchSelector,
} from "../lastLoadedRepositoryBranchesSelectedFileSelector";
import {
  lastLoadedRepositoryBaseBranchesSelector,
  lastLoadedRepositoryCombinedBranchesSelector,
} from "../lastLoadedRepositoryCombinedBranches";
import {
  dedupAndSortRevisions,
  selectRevisionsForBranch,
} from "../lastLoadedRepositoryRevisionsSelector";

import type { RootState } from "../../store";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeBranchEntry(
  overrides: Partial<LoreBranchListEntryEventData> & {
    id: string;
    name: string;
  }
): LoreBranchListEntryEventData {
  return {
    location: 0,
    isCurrent: false,
    category: "",
    latest: "",
    creator: "",
    created: 0,
    deleted: false,
    stack: [],
    ...overrides,
  } as unknown as LoreBranchListEntryEventData;
}

const REMOTE_ON = { local: true, remote: true, archived: false };

function makeBranchState(opts: {
  branchFilter?: typeof REMOTE_ON;
  local?: Record<string, LoreBranchListEntryEventData>;
  remote?: Record<string, LoreBranchListEntryEventData>;
  defaultBranchName?: string;
  selectedBranchId?: string | null;
}): RootState {
  const repoId = "repo-1";
  return {
    repositories: {
      list: {
        [repoId]: {
          id: repoId,
          statusRevision: {
            branch: opts.selectedBranchId ?? "",
            branchName: opts.defaultBranchName ?? "",
          },
        },
      },
      lastLoadedRepositoryHash: repoId,
    },
    branches: {
      list: {
        [repoId]: {
          local: opts.local ?? {},
          remote: opts.remote ?? {},
          isListingBranches: false,
        },
      },
      defaultBranchName: opts.defaultBranchName ?? "",
      selectedBranchId: opts.selectedBranchId ?? null,
    },
    users: { list: {} },
    global: { branchFilter: opts.branchFilter ?? REMOTE_ON },
  } as unknown as RootState;
}

// ---------------------------------------------------------------------------
// lastLoadedRepositoryBaseBranchesSelector
// ---------------------------------------------------------------------------

describe("Remote filter", () => {
  const remoteOff = { ...REMOTE_ON, remote: false };
  const local = {
    "b-main": makeBranchEntry({ id: "b-main", name: "main" }),
  };
  const remote = {
    "b-main": makeBranchEntry({ id: "b-main", name: "main" }),
    "b-only": makeBranchEntry({ id: "b-only", name: "remote-only" }),
  };

  it("remote off hides remote-only branches from pickers", () => {
    const state = makeBranchState({ local, remote, branchFilter: remoteOff });
    expect(
      lastLoadedRepositoryBaseBranchesSelector(state).map((b) => b.name)
    ).toEqual(["main"]);
    expect(lastLoadedRepositoryBranchesSelector(state).remote).toEqual([]);
  });

  it("remote on keeps remote-only branches", () => {
    const state = makeBranchState({ local, remote });
    expect(
      lastLoadedRepositoryBaseBranchesSelector(state).map((b) => b.name)
    ).toEqual(["main", "remote-only"]);
  });

  it("remote off shows no Remote tag in the combined list", () => {
    const state = makeBranchState({ local, remote, branchFilter: remoteOff });
    const combined = lastLoadedRepositoryCombinedBranchesSelector(state);
    expect(combined).toHaveLength(1);
    expect(combined[0].remoteRevision).toBeUndefined();
  });

  it("a remote error does not force a refetch while remote is off", () => {
    const withError = (branchFilter: typeof REMOTE_ON) => {
      const state = makeBranchState({ local, remote, branchFilter });
      const entry = state.branches.list["repo-1"];
      entry.hasCompletedBranchList = true;
      entry.listStatus = {
        local: {
          listing: false,
          completedOnce: true,
          error: null,
          listedAt: 1,
        },
        remote: {
          listing: false,
          completedOnce: false,
          error: { message: "offline" },
          listedAt: null,
        },
      } as never;
      return state;
    };
    expect(
      lastLoadedRepositoryBranchListNeedsRefetchSelector(withError(REMOTE_ON))
    ).toBe(true);
    expect(
      lastLoadedRepositoryBranchListNeedsRefetchSelector(withError(remoteOff))
    ).toBe(false);
  });
});

describe("lastLoadedRepositoryBaseBranchesSelector", () => {
  it("returns [] when no repository is loaded", () => {
    const state = {
      repositories: { list: {}, lastLoadedRepositoryHash: "" },
      branches: { list: {}, defaultBranchName: "", selectedBranchId: null },
      users: { list: {} },
      global: { branchFilter: REMOTE_ON },
    } as unknown as RootState;
    expect(lastLoadedRepositoryBaseBranchesSelector(state)).toEqual([]);
  });

  it("filters out personal branches", () => {
    const state = makeBranchState({
      local: {
        b1: makeBranchEntry({
          id: "b1",
          name: "main",
          category: "shared",
          created: 1000,
        }),
        b2: makeBranchEntry({
          id: "b2",
          name: "alice-personal",
          category: "personal",
          created: 2000,
        }),
      },
    });
    const result = lastLoadedRepositoryBaseBranchesSelector(state);
    expect(result.map((b) => b.name)).toEqual(["main"]);
  });

  it("sorts default branch first", () => {
    const state = makeBranchState({
      local: {
        b1: makeBranchEntry({
          id: "b1",
          name: "feature",
          created: 3000,
        }),
        b2: makeBranchEntry({
          id: "b2",
          name: "main",
          created: 1000,
        }),
      },
      defaultBranchName: "main",
    });
    const result = lastLoadedRepositoryBaseBranchesSelector(state);
    expect(result[0].name).toBe("main");
    expect(result[1].name).toBe("feature");
  });

  it("sorts current branch second (after default)", () => {
    const state = makeBranchState({
      local: {
        b1: makeBranchEntry({
          id: "b1",
          name: "main",
          created: 1000,
          isCurrent: false,
        }),
        b2: makeBranchEntry({
          id: "b2",
          name: "feature-a",
          created: 2000,
          isCurrent: false,
        }),
        b3: makeBranchEntry({
          id: "b3",
          name: "current-branch",
          created: 1500,
          isCurrent: true,
        }),
      },
      defaultBranchName: "main",
      selectedBranchId: "b3",
    });
    const result = lastLoadedRepositoryBaseBranchesSelector(state);
    expect(result[0].name).toBe("main");
    expect(result[1].name).toBe("current-branch");
    expect(result[2].name).toBe("feature-a");
  });

  it("handles local-only branches (no remote counterpart)", () => {
    const state = makeBranchState({
      local: {
        b1: makeBranchEntry({
          id: "b1",
          name: "local-only",
          created: 1000,
        }),
      },
      remote: {},
    });
    const result = lastLoadedRepositoryBaseBranchesSelector(state);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("local-only");
    expect(result[0].remoteRevision).toBeUndefined();
  });

  it("handles remote-only branches (no local counterpart)", () => {
    const state = makeBranchState({
      local: {},
      remote: {
        b1: makeBranchEntry({
          id: "b1",
          name: "remote-only",
          latest: "remote-hash",
          created: 1000,
        }),
      },
    });
    const result = lastLoadedRepositoryBaseBranchesSelector(state);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("remote-only");
  });

  it("merges local+remote into one entry with remoteRevision grafted", () => {
    const state = makeBranchState({
      local: {
        b1: makeBranchEntry({
          id: "b1",
          name: "shared-branch",
          latest: "local-hash",
          created: 1000,
        }),
      },
      remote: {
        b1: makeBranchEntry({
          id: "b1",
          name: "shared-branch",
          latest: "remote-hash",
          created: 1000,
        }),
      },
    });
    const result = lastLoadedRepositoryBaseBranchesSelector(state);
    // Merged into one entry (local wins, remote grafts remoteRevision).
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("shared-branch");
    expect(result[0].latest).toBe("local-hash");
    expect(result[0].remoteRevision).toBe("remote-hash");
  });

  it("sorts remaining branches by created DESC (newest first)", () => {
    const state = makeBranchState({
      local: {
        b1: makeBranchEntry({ id: "b1", name: "old", created: 1000 }),
        b2: makeBranchEntry({ id: "b2", name: "newest", created: 3000 }),
        b3: makeBranchEntry({ id: "b3", name: "mid", created: 2000 }),
      },
    });
    const result = lastLoadedRepositoryBaseBranchesSelector(state);
    expect(result.map((b) => b.name)).toEqual(["newest", "mid", "old"]);
  });
});

// ---------------------------------------------------------------------------
// dedupAndSortRevisions
// ---------------------------------------------------------------------------

describe("dedupAndSortRevisions", () => {
  function makeRevision(
    revision: string,
    revisionNumber: number,
    timestamp: number
  ) {
    return {
      revision,
      revisionNumber,
      parent: ["", ""],
      metadata: {
        repositoryId: "repo-1",
        branch: "main",
        timestamp,
        title: "",
        message: null,
        "merged-by": "",
        "created-by": "",
        "committed-by": "",
        "reviewed-by": "",
        "change-request": "",
        "status-checks": "",
      },
    };
  }

  it("returns [] for undefined input", () => {
    expect(dedupAndSortRevisions(undefined)).toEqual([]);
  });

  it("returns [] for empty record", () => {
    expect(dedupAndSortRevisions({})).toEqual([]);
  });

  it("deduplicates entries sharing a revision hash", () => {
    const revisions: Record<string, ReturnType<typeof makeRevision>> = {
      "key-a": makeRevision("dup-hash", 5, 100),
      "key-b": makeRevision("dup-hash", 5, 100),
      "key-c": makeRevision("unique", 3, 200),
    };
    const result = dedupAndSortRevisions(
      revisions as unknown as Parameters<typeof dedupAndSortRevisions>[0]
    );
    expect(result).toHaveLength(2);
    expect(result.map((r) => r.revision)).toEqual(["dup-hash", "unique"]);
  });

  it("sorts by revisionNumber DESC", () => {
    const revisions: Record<string, ReturnType<typeof makeRevision>> = {
      r1: makeRevision("r1", 10, 100),
      r2: makeRevision("r2", 50, 200),
      r3: makeRevision("r3", 30, 300),
    };
    const result = dedupAndSortRevisions(
      revisions as unknown as Parameters<typeof dedupAndSortRevisions>[0]
    );
    expect(result.map((r) => r.revisionNumber)).toEqual([50, 30, 10]);
  });

  it("uses timestamp DESC as tiebreak when revisionNumbers are equal", () => {
    const revisions: Record<string, ReturnType<typeof makeRevision>> = {
      r1: makeRevision("r1", 10, 100),
      r2: makeRevision("r2", 10, 300),
      r3: makeRevision("r3", 10, 200),
    };
    const result = dedupAndSortRevisions(
      revisions as unknown as Parameters<typeof dedupAndSortRevisions>[0]
    );
    expect(result.map((r) => r.revision)).toEqual(["r2", "r3", "r1"]);
  });
});

// ---------------------------------------------------------------------------
// selectRevisionsForBranch
// ---------------------------------------------------------------------------

describe("selectRevisionsForBranch", () => {
  function makeRevisionState(
    repositoryId: string,
    branchId: string,
    revisions: Record<string, { revision: string; revisionNumber: number }>
  ): RootState {
    const branchMap: Record<string, unknown> = {};
    for (const [key, rev] of Object.entries(revisions)) {
      branchMap[key] = {
        ...rev,
        parent: ["", ""],
        metadata: {
          repositoryId,
          branch: branchId,
          timestamp: 0,
          title: "",
          message: null,
          "merged-by": "",
          "created-by": "",
          "committed-by": "",
          "reviewed-by": "",
          "change-request": "",
          "status-checks": "",
        },
      };
    }
    return {
      revisions: {
        list: {
          [repositoryId]: shardBranchRevisions({ [branchId]: branchMap }),
        },
      },
    } as unknown as RootState;
  }

  it("returns [] when repositoryId is undefined", () => {
    const state = { revisions: { list: {} } } as unknown as RootState;
    expect(selectRevisionsForBranch(state, undefined, "b1")).toEqual([]);
  });

  it("returns [] when no slice entry exists for the branch", () => {
    const state = {
      revisions: { list: { "repo-1": shardBranchRevisions({}) } },
    } as unknown as RootState;
    expect(selectRevisionsForBranch(state, "repo-1", "missing")).toEqual([]);
  });

  it("returns deduped and sorted revisions for a branch", () => {
    const state = makeRevisionState("repo-1", "b1", {
      r1: { revision: "r1", revisionNumber: 5 },
      r2: { revision: "r2", revisionNumber: 10 },
      r3: { revision: "r3", revisionNumber: 1 },
    });
    const result = selectRevisionsForBranch(state, "repo-1", "b1");
    expect(result.map((r) => r.revisionNumber)).toEqual([10, 5, 1]);
  });
});

// ---------------------------------------------------------------------------
// currentRevisionSelector
// ---------------------------------------------------------------------------

describe("currentRevisionSelector", () => {
  it("returns the statusRevision.revision when a repo is loaded", () => {
    const state = {
      repositories: {
        list: {
          "repo-1": {
            id: "repo-1",
            statusRevision: { revision: "abc123" },
          },
        },
        lastLoadedRepositoryHash: "repo-1",
      },
    } as unknown as RootState;
    expect(currentRevisionSelector(state)).toBe("abc123");
  });

  it("returns null when no repository is loaded", () => {
    const state = {
      repositories: {
        list: {},
        lastLoadedRepositoryHash: "",
      },
    } as unknown as RootState;
    expect(currentRevisionSelector(state)).toBeNull();
  });

  it("returns null when statusRevision has no revision", () => {
    const state = {
      repositories: {
        list: {
          "repo-1": {
            id: "repo-1",
            statusRevision: {},
          },
        },
        lastLoadedRepositoryHash: "repo-1",
      },
    } as unknown as RootState;
    expect(currentRevisionSelector(state)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// archivedBranchesSelector
// ---------------------------------------------------------------------------

describe("archivedBranchesSelector", () => {
  function makeArchivedState(
    archived: Record<string, LoreBranchListEntryEventData>
  ): RootState {
    return {
      repositories: {
        list: {
          "repo-1": { id: "repo-1", statusRevision: {} },
        },
        lastLoadedRepositoryHash: "repo-1",
      },
      archivedBranches: {
        list: { "repo-1": archived },
      },
    } as unknown as RootState;
  }

  it("returns [] when no repository is loaded", () => {
    const state = {
      repositories: { list: {}, lastLoadedRepositoryHash: "" },
      archivedBranches: { list: {} },
    } as unknown as RootState;
    expect(archivedBranchesSelector(state)).toEqual([]);
  });

  it("returns [] when no archived entries exist for the repo", () => {
    const state = {
      repositories: {
        list: { "repo-1": { id: "repo-1", statusRevision: {} } },
        lastLoadedRepositoryHash: "repo-1",
      },
      archivedBranches: { list: {} },
    } as unknown as RootState;
    expect(archivedBranchesSelector(state)).toEqual([]);
  });

  it("returns entries from the archived slice for the active repo", () => {
    const entry1 = makeBranchEntry({ id: "a1", name: "gone-feature" });
    const entry2 = makeBranchEntry({ id: "a2", name: "old-branch" });
    const state = makeArchivedState({ a1: entry1, a2: entry2 });
    const result = archivedBranchesSelector(state);
    expect(result).toHaveLength(2);
    expect(result.map((b) => b.id).sort()).toEqual(["a1", "a2"]);
  });

  it("entries are already deduped by id (slice keys by id)", () => {
    // The slice keys by id, so duplicates can't accumulate. This test
    // verifies the selector returns the correct count.
    const entry = makeBranchEntry({ id: "a1", name: "gone" });
    const state = makeArchivedState({ a1: entry });
    const result = archivedBranchesSelector(state);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("a1");
  });
});
