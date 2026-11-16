// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useCallback, useEffect, useRef } from "react";

import type { FocusTarget } from "../../state/slices/revisionsSlice";
import type { IBranchStateController } from "../graph/branchStateController";
import type { IBranchRenderRecord } from "../graph/renderTypes";

// Returns a selector for selections that come without a focus (a label click),
// so they share the ref a later rebuild re-applies.
export const useFocusSelection = (
  controller: IBranchStateController | null,
  focusTarget: FocusTarget | null,
  branchRecords: Record<string, IBranchRenderRecord>
): ((branchId: string) => void) => {
  const selectedBranchIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!controller) return;
    if (focusTarget !== null)
      selectedBranchIdRef.current = focusTarget.branchId;
    const selected = selectedBranchIdRef.current;
    if (selected !== null && !(selected in branchRecords)) {
      selectedBranchIdRef.current = null;
    }
    controller.setSelected(selectedBranchIdRef.current);
  }, [controller, focusTarget, branchRecords]);

  return useCallback(
    (branchId: string) => {
      selectedBranchIdRef.current = branchId;
      controller?.setSelected(branchId);
    },
    [controller]
  );
};
