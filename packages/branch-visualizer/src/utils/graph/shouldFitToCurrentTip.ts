// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export interface IFitToCurrentTipArgs {
  fittedBranchId: string | null | undefined;
  currentBranchId: string | null;
  fittedLatest: string | undefined;
  currentLatest: string | undefined;
  targetNodeId: string | undefined;
  focusActedSinceFit?: boolean;
}

// Fit on first reveal / branch switch, then again only once the node for a new
// tip has actually arrived — a latest that changed before its revision loaded
// waits, and other branches arriving never refit.
export const shouldFitToCurrentTip = ({
  fittedBranchId,
  currentBranchId,
  fittedLatest,
  currentLatest,
  targetNodeId,
  focusActedSinceFit = false,
}: IFitToCurrentTipArgs): boolean => {
  if (fittedBranchId !== currentBranchId) return true;
  if (fittedLatest === undefined && focusActedSinceFit) return false;
  return currentLatest !== fittedLatest && targetNodeId === currentLatest;
};
