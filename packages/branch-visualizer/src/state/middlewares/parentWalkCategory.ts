// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isPersonal } from "../../utils/isPersonal";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";

export type ParentWalkLocation = { onlyLocal?: boolean; onlyRemote: boolean };

export interface IPendingParentWalk {
  parentRevisionId: string;
  walks: ParentWalkLocation[];
}

export type ParentBranchCategory = "personal" | "nonPersonal";

export const createParentWalkCategoryQueue = () => {
  let knownPersonal: Record<string, true> = Object.create(null);
  let knownNonPersonal: Record<string, true> = Object.create(null);
  let awaiting: Record<string, IPendingParentWalk[]> = Object.create(null);
  return {
    markPersonal(branchId: string) {
      knownPersonal[branchId] = true;
    },
    markNonPersonal(branchId: string) {
      knownNonPersonal[branchId] = true;
    },
    categoryOf(
      branchId: string,
      archivedBranches: Record<string, LoreBranchListEntryEventData>
    ): ParentBranchCategory | undefined {
      if (knownPersonal[branchId]) return "personal";
      if (knownNonPersonal[branchId]) return "nonPersonal";
      const archived = archivedBranches[branchId];
      if (!archived) return undefined;
      return isPersonal(archived) ? "personal" : "nonPersonal";
    },
    enqueue(branchId: string, pending: IPendingParentWalk): boolean {
      const isFirst = awaiting[branchId] === undefined;
      (awaiting[branchId] ??= []).push(pending);
      return isFirst;
    },
    take(branchId: string): IPendingParentWalk[] {
      const pending = awaiting[branchId] ?? [];
      delete awaiting[branchId];
      return pending;
    },
    reset() {
      knownPersonal = Object.create(null);
      knownNonPersonal = Object.create(null);
      awaiting = Object.create(null);
    },
  };
};
