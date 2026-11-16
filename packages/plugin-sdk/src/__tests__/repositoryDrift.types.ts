// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Compile-only drift assertions for the hand-inlined repository types. This
// file is NOT a Vitest test and is never executed: `build:check` (tsc
// --noEmit over src/**, run by `build`) compiling it without errors IS the
// assertion. tsdown excludes `src/**/__tests__/**`, so nothing here reaches
// dist/.
//
// `repository.ts` declares its types by hand so consumers need no
// `@lore-vcs/sdk` install. A field upstream *gains* cannot be caught by the
// host's typecheck: it builds these objects by spreading the raw event, and an
// extra source field is silently dropped. These assertions fail the build
// instead. `@lore-vcs/sdk` is a root dependency, so they run via `postinstall`
// on every `pnpm install` — the only moment a version bump can introduce drift.
//
// The import below is type-only and reaches upstream through a tsconfig `paths`
// alias. Nothing shipped imports it, and the emitted declarations carry no
// reference to it.

import type {
  Branch,
  BranchLocation,
  Revision,
  RevisionHistoryMetadata,
} from "../repository";
import type {
  LoreBranchListEntryEventData,
  LoreRevisionHistoryEntryEventData,
} from "@lore-vcs/sdk/types/events";

// `readonly` is ignored when checking property assignability but honoured for
// arrays and tuples, so the reverse direction needs it stripped from both sides
// or `stack` and `parent` fail for a reason that has nothing to do with drift.
type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };

// --- Branch --------------------------------------------------------------

type BranchProjectedKeys = "location" | "isCurrent";

type ProjectedBranch = Omit<
  LoreBranchListEntryEventData,
  BranchProjectedKeys
> & {
  location: BranchLocation;
  isCurrent: boolean;
};

const _branchForward: Branch = {} as ProjectedBranch;
const _branchBackward: Mutable<ProjectedBranch> = {} as Mutable<Branch>;

// `Omit` is a silent no-op for a key the source lacks, so an upstream rename
// would leave the projection looking correct while leaking the raw field — with
// its numeric enum type — onto the public surface.
type AssertBranchProjectionKeys =
  BranchProjectedKeys extends keyof LoreBranchListEntryEventData
    ? true
    : {
        ERROR: "projected key no longer exists upstream";
        missing: Exclude<
          BranchProjectedKeys,
          keyof LoreBranchListEntryEventData
        >;
      };

const _branchProjectionKeys: true =
  null as unknown as AssertBranchProjectionKeys;

// --- Revision ------------------------------------------------------------

// `metadata` is folded on by the lore middleware from METADATA events rather
// than emitted by the FFI, so the projection adds it instead of omitting one.
type ProjectedRevision = LoreRevisionHistoryEntryEventData & {
  metadata: RevisionHistoryMetadata;
};

const _revisionForward: Revision = {} as ProjectedRevision;
const _revisionBackward: Mutable<ProjectedRevision> = {} as Mutable<Revision>;

// Were upstream to declare its own `metadata`, the intersection above would
// merge the two shapes rather than fail.
type AssertRevisionMetadataAdded =
  "metadata" extends keyof LoreRevisionHistoryEntryEventData
    ? {
        ERROR: "upstream now declares `metadata`; the projection must omit or rename it";
      }
    : true;

const _revisionMetadataAdded: true =
  null as unknown as AssertRevisionMetadataAdded;
