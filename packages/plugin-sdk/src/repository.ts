// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Public repository types. These mirror the upstream LORE event shapes the
// host's Redux slices store, inlined rather than re-exported so a consumer who
// only needs the types does not have to install `@lore-vcs/sdk`.
//
// Fully `readonly`: these objects alias the host's live Redux state, so a
// plugin holding one must not be able to mutate it in place.

// The host stores local and remote branches separately; the namespace
// flattens them into one list, so `location` marks each branch's origin.
export type BranchLocation = "local" | "remote";

// One link in a branch's ancestor chain — the parent branch and the revision
// where the branch-off happened. Visualizers draw cross-branch connectors
// from it.
export interface BranchPoint {
  readonly branch: string;
  readonly revision: string;
}

// A branch as the host exposes it, with two projections over the upstream
// branch-list entry: `location` as a string (not the numeric enum) and
// `isCurrent` recomputed as `id === selectedBranchId`. Everything else is the
// upstream value, untouched — `latest` is the revision the branch points at,
// `stack` its ancestor chain.
export interface Branch {
  readonly location: BranchLocation;
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly latest: string;
  readonly stack: readonly BranchPoint[];
  readonly creator: string;
  readonly created: number;
  readonly isCurrent: boolean;
  readonly archived: boolean;
}

// Metadata blob the lore middleware folds onto each revision entry from
// METADATA events (tag=3). Kebab-case keys come from the upstream LORE schema
// — read with bracket notation: `r.metadata["committed-by"]`.
export interface RevisionHistoryMetadata {
  readonly repositoryId: string;
  readonly timestamp: number;
  readonly title: string;
  readonly message: string | null;
  readonly branch: string;
  readonly "merged-by": string;
  readonly "created-by": string;
  readonly "committed-by": string;
  readonly "reviewed-by": string;
  readonly "change-request": string;
  readonly "status-checks": string;
  readonly "reverted-from"?: string;
  readonly "cherry-picked-from"?: string;
}

// Revision — the slice entry shape, verbatim. Entry data (`revision`,
// `revisionNumber`, `parent`) is FFI-emitted; human-readable fields live under
// `.metadata`. `parent[0]` is the direct parent; `parent[1]` is a merge's other
// parent, or the all-zeros sentinel when the revision is not a merge.
export interface Revision {
  readonly revision: string;
  readonly revisionNumber: number;
  readonly parent: readonly [string, string];
  readonly metadata: RevisionHistoryMetadata;
}
