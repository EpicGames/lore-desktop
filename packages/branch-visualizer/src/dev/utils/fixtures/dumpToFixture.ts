// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { IDebugDump } from "../../../debug/createDebugDump";
import type { IBranch, IRevision, IUser } from "../mockData.js";
import type { IMockFixture } from "./types.js";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

interface IDumpRevision {
  revision: string;
  revisionNumber: number;
  parent: string[];
  metadata: {
    branch: string;
    timestamp: number;
    message: string;
    "created-by": string;
  };
}

interface IDumpRedux {
  branchesSlice?: {
    list?: {
      local?: LoreBranchListEntryEventData[];
      remote?: LoreBranchListEntryEventData[];
    };
    archivedBranches?: Record<string, LoreBranchListEntryEventData>;
  };
  revisionsSlice?: {
    list?: {
      local?: Record<string, Record<string, IDumpRevision>>;
      remote?: Record<string, Record<string, IDumpRevision>>;
    };
    parentResolutionRevisions?: Record<string, IDumpRevision>;
    currentRevision?: string | null;
  };
  usersSlice?: {
    list?: Record<string, { name: string }>;
    currentUserId?: string | null;
  };
}

const toBranch = (entry: LoreBranchListEntryEventData): IBranch => ({
  id: entry.id,
  name: entry.name,
  parentId: entry.stack[0]?.branch ?? "",
  branchPoint: entry.stack[0]?.revision ?? "",
  category: entry.category,
  latest: "",
  latestRemote: "",
  createdAt: entry.created,
  createdBy: { id: entry.creator },
  isCurrent: false,
});

const toRevision = (entry: IDumpRevision): IRevision => ({
  id: entry.revision,
  branchId: entry.metadata.branch,
  message: entry.metadata.message,
  parentIdSelf: entry.parent[0] ?? "",
  parentIdMerge: entry.parent[1] ?? "",
  createdAt: entry.metadata.timestamp,
  createdBy: { id: entry.metadata["created-by"] },
  number: entry.revisionNumber,
});

const collectBranches = (
  redux: IDumpRedux,
  currentRevision: string | null
): Record<string, IBranch> => {
  const branches: Record<string, IBranch> = Object.create(null);
  for (const entry of redux.branchesSlice?.list?.local ?? []) {
    const branch = branches[entry.id] ?? toBranch(entry);
    branch.latest = entry.latest;
    if (entry.isCurrent) {
      branch.isCurrent = true;
      if (currentRevision) branch.currentRevisionOverride = currentRevision;
    }
    branches[entry.id] = branch;
  }
  for (const entry of redux.branchesSlice?.list?.remote ?? []) {
    const branch = branches[entry.id] ?? toBranch(entry);
    branch.latestRemote = entry.latest;
    branches[entry.id] = branch;
  }
  for (const entry of Object.values(
    redux.branchesSlice?.archivedBranches ?? {}
  )) {
    const branch = toBranch(entry);
    branch.latest = entry.latest;
    branch.latestRemote = entry.latest;
    branch.isArchived = true;
    branches[entry.id] = branch;
  }
  return branches;
};

const collectRevisions = (redux: IDumpRedux): Record<string, IRevision> => {
  const revisions: Record<string, IRevision> = Object.create(null);
  const add = (entry: IDumpRevision) => {
    revisions[entry.revision] = toRevision(entry);
  };
  for (const location of ["local", "remote"] as const) {
    for (const byRevision of Object.values(
      redux.revisionsSlice?.list?.[location] ?? {}
    )) {
      Object.values(byRevision).forEach(add);
    }
  }
  Object.values(redux.revisionsSlice?.parentResolutionRevisions ?? {}).forEach(
    add
  );
  return revisions;
};

const collectUsers = (redux: IDumpRedux): Record<string, IUser> => {
  const users: Record<string, IUser> = Object.create(null);
  const list = redux.usersSlice?.list ?? {};
  const currentUserId = redux.usersSlice?.currentUserId ?? null;
  if (currentUserId && list[currentUserId]) {
    users[currentUserId] = {
      id: currentUserId,
      name: list[currentUserId].name,
    };
  }
  for (const [id, user] of Object.entries(list)) {
    if (id !== currentUserId) users[id] = { id, name: user.name };
  }
  return users;
};

export const dumpToFixture = (
  dump: IDebugDump
): { fixture: IMockFixture; reuseLanes: boolean } => {
  const redux = dump.redux as IDumpRedux;
  const currentRevision = redux.revisionsSlice?.currentRevision ?? null;
  return {
    fixture: {
      id: `dump:${dump.meta.timestamp}`,
      label: `Dump ${dump.meta.timestamp}`,
      branches: collectBranches(redux, currentRevision),
      revisions: collectRevisions(redux),
      users: collectUsers(redux),
    },
    reuseLanes: dump.props?.reuseLanes === true,
  };
};
