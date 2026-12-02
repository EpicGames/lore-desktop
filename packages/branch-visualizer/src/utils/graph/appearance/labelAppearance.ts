// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isCreatorPending } from "../../isCreatorPending";
import { isPersonal } from "../../isPersonal";
import { ELLIPSIS, GRAPH_WHITE } from "../constants";
import {
  PERSONAL_BRANCH_HEX,
  TEXT_ON_PERSONAL_BRANCH_HEX,
} from "../getColorFromString";
import { semanticAttrs } from "./edgeAppearance";

import type { TSemanticAttrs, TTranslate } from "./edgeAppearance";
import type { IBranchListEntry } from "../../../state/selectors/selectBranches";
import type { IResolvedUser } from "../../../state/slices/usersSlice";
import type { HexColor } from "../getColorFromString";

export interface ILabelAppearanceContext {
  branchesWithColorById: Record<
    string,
    { branch: IBranchListEntry; color: HexColor }
  >;
  revealedArchivedBranchIds: Record<string, true>;
  otherUsersPersonalBranchIds: Record<string, true>;
  users: Record<string, IResolvedUser>;
  syncedBranchId: string | null;
  viewedBranchId: string | null;
  menuEnabled: boolean;
  switchEnabled: boolean;
  selectEnabled: boolean;
  t: TTranslate;
}

export interface ILabelVars {
  "--label-fill": HexColor;
  "--label-text": string;
}

export interface ILabelAppearance {
  vars: ILabelVars;
  attrs: TSemanticAttrs;
  displayedName: string;
  color: HexColor;
  contrastText: boolean;
  isRevealedArchived: boolean;
  showSyncedCheck: boolean;
  showViewedEye: boolean;
  interactive: boolean;
}

export const resolveLabelAppearance = (
  label: { branchId: string; branchName: string },
  ctx: ILabelAppearanceContext
): ILabelAppearance | null => {
  const entry = ctx.branchesWithColorById[label.branchId];
  if (!entry) return null;
  const isRevealedArchived = label.branchId in ctx.revealedArchivedBranchIds;
  const displayedName = isCreatorPending(entry.branch, ctx.users)
    ? ELLIPSIS
    : isRevealedArchived
      ? ctx.t("archive.displayName", { name: label.branchName })
      : label.branchName;
  const showSyncedCheck = ctx.syncedBranchId === label.branchId;
  const showViewedEye =
    !showSyncedCheck && ctx.viewedBranchId === label.branchId;
  const contrastText = entry.color === PERSONAL_BRANCH_HEX;
  const interactive =
    (ctx.menuEnabled || ctx.switchEnabled || ctx.selectEnabled) &&
    !(label.branchId in ctx.otherUsersPersonalBranchIds);
  return {
    vars: {
      "--label-fill": entry.color,
      "--label-text": contrastText ? TEXT_ON_PERSONAL_BRANCH_HEX : GRAPH_WHITE,
    },
    attrs: semanticAttrs({
      "data-personal": isPersonal(entry.branch),
      "data-revealed-archived": isRevealedArchived,
      "data-synced": showSyncedCheck,
      "data-viewed": showViewedEye,
      "data-interactive": interactive,
    }),
    displayedName,
    color: entry.color,
    contrastText,
    isRevealedArchived,
    showSyncedCheck,
    showViewedEye,
    interactive,
  };
};
