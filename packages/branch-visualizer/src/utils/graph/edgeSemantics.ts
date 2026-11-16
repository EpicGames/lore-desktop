// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isPersonal } from "../isPersonal";

import type { IBranchListEntry } from "../../state/selectors/selectBranches";
import type { IGraphEdge } from "../../types/types";

// What the old S_SHAPE test stood in for. Keying de-emphasis on geometry
// suppressed every merge from a deeper lane; keying it on isMergeEdge
// suppressed every merge.
export const isSyncIntoPersonalBranchEdge = (
  edge: IGraphEdge,
  fromBranch: IBranchListEntry | undefined,
  toBranch: IBranchListEntry | undefined
): boolean => {
  if (!edge.isMergeEdge || !fromBranch || !toBranch) return false;
  if (fromBranch.id === toBranch.id) return false;
  if (!isPersonal(fromBranch) || isPersonal(toBranch)) return false;
  return fromBranch.stack[0]?.branch === toBranch.id;
};
