// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { revisionsHistorySelectedBranchIdSelector } from "@renderer/state/selectors/revisionsHistorySelectedBranchIdSelector";
import { selectRevisionsBranch } from "@renderer/state/slices/revisionsSlice";
import { useCallback } from "react";

import { BranchSelectorConnected } from "../BranchSelectorConnected";

export const RevisionsBranchSelectorConnected = () => {
  const dispatch = useAppDispatch();
  const selectedBranchId = useAppSelector(
    revisionsHistorySelectedBranchIdSelector
  );

  const onBranchChange = useCallback(
    (branchId: string) => {
      dispatch(selectRevisionsBranch(branchId));
    },
    [dispatch]
  );

  return (
    <BranchSelectorConnected
      onBranchChange={onBranchChange}
      selectedBranchId={selectedBranchId}
    />
  );
};
