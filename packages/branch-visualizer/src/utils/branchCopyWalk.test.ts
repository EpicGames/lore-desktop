// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";

import {
  isCopyComplete,
  isRemoteCopyCoveredByLocal,
  walkStartForCopy,
} from "./branchCopyWalk";

import type { BranchCopy, RevisionBuckets } from "./branchCopyWalk";

const ZEROS = "0".repeat(64);
const FORK = "fork-rev";

const rev = (parent: string, timestamp: number) => ({
  parent: [parent, ""],
  metadata: { timestamp },
});

const copy = (latest: string, forkPoint: string | undefined = FORK) =>
  ({
    id: "feature-x",
    latest,
    stack: forkPoint ? [{ revision: forkPoint }] : [],
  }) as BranchCopy;

const buckets = (
  local: Record<string, ReturnType<typeof rev>> = {},
  remote: Record<string, ReturnType<typeof rev>> = {}
): RevisionBuckets => ({
  local: Object.keys(local).length ? { "feature-x": local } : {},
  remote: Object.keys(remote).length ? { "feature-x": remote } : {},
});

describe("walkStartForCopy", () => {
  it("starts at the tip when the tip is not loaded", () => {
    expect(
      walkStartForCopy(buckets(), LoreBranchLocation.REMOTE, copy("rev-d"))
    ).toBe("rev-d");
  });

  it("starts at the deepest revision connected to the tip", () => {
    const state = buckets(
      {},
      { "rev-d": rev("rev-c", 4), "rev-c": rev("rev-b", 3) }
    );
    expect(
      walkStartForCopy(state, LoreBranchLocation.REMOTE, copy("rev-d"))
    ).toBe("rev-c");
  });

  it("follows the chain through revisions filed in the other bucket", () => {
    const state = buckets(
      { "rev-b": rev("rev-a", 2), "rev-a": rev(FORK, 1) },
      { "rev-d": rev("rev-c", 4), "rev-c": rev("rev-b", 3) }
    );
    expect(
      walkStartForCopy(state, LoreBranchLocation.REMOTE, copy("rev-d"))
    ).toBe("rev-a");
  });

  it("restarts above a hole left by a push that was only partly inside the window", () => {
    const state = buckets(
      { "rev-a": rev(FORK, 1) },
      {
        "rev-e": rev("rev-f", 6),
        "rev-d": rev("rev-c", 4),
        "rev-c": rev("rev-b", 3),
      }
    );
    expect(
      walkStartForCopy(state, LoreBranchLocation.REMOTE, copy("rev-e"))
    ).toBe("rev-e");
  });

  it("uses the oldest revision of its own bucket for a legacy all-zero tip", () => {
    const state = buckets({
      "rev-r": rev("rev-q", 5),
      "rev-s": rev("rev-r", 6),
    });
    expect(walkStartForCopy(state, LoreBranchLocation.LOCAL, copy(ZEROS))).toBe(
      "rev-r"
    );
  });

  it("has no start for an all-zero tip with nothing loaded", () => {
    expect(
      walkStartForCopy(buckets(), LoreBranchLocation.LOCAL, copy(ZEROS))
    ).toBeUndefined();
  });
});

describe("isCopyComplete", () => {
  it("is complete when the connected chain below the tip ends at the fork point", () => {
    const state = buckets({ "rev-b": rev("rev-a", 2), "rev-a": rev(FORK, 1) });
    expect(isCopyComplete(state, LoreBranchLocation.LOCAL, copy("rev-b"))).toBe(
      true
    );
  });

  it("is complete when the connected chain ends at the root", () => {
    const state = buckets({ "rev-b": rev("rev-a", 2), "rev-a": rev(ZEROS, 1) });
    expect(
      isCopyComplete(state, LoreBranchLocation.LOCAL, copy("rev-b", undefined))
    ).toBe(true);
  });

  it("is not complete when the tip is not loaded", () => {
    expect(
      isCopyComplete(buckets(), LoreBranchLocation.REMOTE, copy("rev-d"))
    ).toBe(false);
  });

  it("is complete when an unloaded tip is the fork point itself", () => {
    expect(
      isCopyComplete(buckets(), LoreBranchLocation.LOCAL, copy(FORK))
    ).toBe(true);
  });

  it("is not complete when the chain stops above a hole, even if the fork-adjacent revision is loaded", () => {
    const state = buckets({
      "rev-c": rev("rev-b", 3),
      "rev-a": rev(FORK, 1),
    });
    expect(isCopyComplete(state, LoreBranchLocation.LOCAL, copy("rev-c"))).toBe(
      false
    );
  });

  it("counts revisions filed in the other bucket toward completion", () => {
    const state = buckets(
      { "rev-a": rev(FORK, 1) },
      {
        "rev-d": rev("rev-c", 4),
        "rev-c": rev("rev-b", 3),
        "rev-b": rev("rev-a", 2),
      }
    );
    expect(
      isCopyComplete(state, LoreBranchLocation.REMOTE, copy("rev-d"))
    ).toBe(true);
    expect(isCopyComplete(state, LoreBranchLocation.LOCAL, copy("rev-a"))).toBe(
      true
    );
  });

  it("is complete for an all-zero tip with nothing loaded", () => {
    expect(
      isCopyComplete(buckets(), LoreBranchLocation.REMOTE, copy(ZEROS))
    ).toBe(true);
  });

  it("judges an all-zero tip by its own bucket's oldest revision", () => {
    expect(
      isCopyComplete(
        buckets({ "rev-r": rev("rev-q", 5) }),
        LoreBranchLocation.LOCAL,
        copy(ZEROS)
      )
    ).toBe(false);
    expect(
      isCopyComplete(
        buckets({ "rev-r": rev(FORK, 5) }),
        LoreBranchLocation.LOCAL,
        copy(ZEROS)
      )
    ).toBe(true);
  });
});

describe("isRemoteCopyCoveredByLocal", () => {
  it("is false when the branch has no local copy", () => {
    expect(
      isRemoteCopyCoveredByLocal(buckets(), undefined, copy("rev-d"))
    ).toBe(false);
  });

  it("is false when the local entry belongs to a different branch", () => {
    expect(
      isRemoteCopyCoveredByLocal(
        buckets(),
        { ...copy("rev-d"), id: "other" },
        copy("rev-d")
      )
    ).toBe(false);
  });

  it("is true when both tips are equal", () => {
    expect(
      isRemoteCopyCoveredByLocal(buckets(), copy("rev-a"), copy("rev-a"))
    ).toBe(true);
  });

  it("is false when the remote tip is not loaded", () => {
    const state = buckets({ "rev-a": rev(FORK, 1) });
    expect(
      isRemoteCopyCoveredByLocal(state, copy("rev-a"), copy("rev-d"))
    ).toBe(false);
  });

  it("is true when the remote tip is behind the local tip on a loaded chain", () => {
    const state = buckets({
      "rev-c": rev("rev-b", 3),
      "rev-b": rev("rev-a", 2),
      "rev-a": rev(FORK, 1),
    });
    expect(
      isRemoteCopyCoveredByLocal(state, copy("rev-c"), copy("rev-a"))
    ).toBe(true);
  });

  it("is true once the remote-only revisions connect down to the local tip", () => {
    const state = buckets(
      { "rev-a": rev(FORK, 1) },
      {
        "rev-d": rev("rev-c", 4),
        "rev-c": rev("rev-b", 3),
        "rev-b": rev("rev-a", 2),
      }
    );
    expect(
      isRemoteCopyCoveredByLocal(state, copy("rev-a"), copy("rev-d"))
    ).toBe(true);
  });

  it("is false while the remote chain has not reached the local chain", () => {
    const state = buckets(
      { "rev-a": rev(FORK, 1) },
      { "rev-d": rev("rev-c", 4), "rev-c": rev("rev-b", 3) }
    );
    expect(
      isRemoteCopyCoveredByLocal(state, copy("rev-a"), copy("rev-d"))
    ).toBe(false);
  });

  it("is false when the moved remote tip is loaded but a gap separates it from the covered history", () => {
    const state = buckets(
      { "rev-a": rev(FORK, 1) },
      {
        "rev-e": rev("rev-f", 6),
        "rev-d": rev("rev-c", 4),
        "rev-c": rev("rev-b", 3),
        "rev-b": rev("rev-a", 2),
      }
    );
    expect(
      isRemoteCopyCoveredByLocal(state, copy("rev-a"), copy("rev-e"))
    ).toBe(false);
  });

  it("does not count a remote tip filed in the local bucket by another walk unless it connects to the local tip", () => {
    const state = buckets({
      "rev-a": rev(FORK, 1),
      "rev-d": rev("rev-c", 4),
    });
    expect(
      isRemoteCopyCoveredByLocal(state, copy("rev-a"), copy("rev-d"))
    ).toBe(false);
  });

  it("is true for diverged copies once the remote-only segment connects to the shared base", () => {
    const state = buckets(
      { "rev-x": rev("rev-base", 3), "rev-base": rev(FORK, 1) },
      { "rev-y": rev("rev-base", 2) }
    );
    expect(
      isRemoteCopyCoveredByLocal(state, copy("rev-x"), copy("rev-y"))
    ).toBe(true);
  });

  it("is false for diverged copies while the remote-only segment is still disconnected", () => {
    const state = buckets(
      { "rev-x": rev("rev-base", 3), "rev-base": rev(FORK, 1) },
      { "rev-y": rev("rev-w", 2) }
    );
    expect(
      isRemoteCopyCoveredByLocal(state, copy("rev-x"), copy("rev-y"))
    ).toBe(false);
  });

  it("is false for a legacy all-zero local tip", () => {
    const state = buckets({}, { "rev-d": rev(FORK, 4) });
    expect(isRemoteCopyCoveredByLocal(state, copy(ZEROS), copy("rev-d"))).toBe(
      false
    );
  });
});
