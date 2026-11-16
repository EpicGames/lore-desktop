// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { sendPlatformEvent } from "./mockBridge";
import { PlatformEventTag } from "../../types/platformEvents";

interface IEditorUnarchiveBranchArgs {
  id?: string;
}

const SIMULATED_ENGINE_DELAY_MS = 100;

export const handleEditorUnarchiveBranch = (
  correlationId: string,
  args: string
) => {
  const parsed = JSON.parse(args || "{}") as IEditorUnarchiveBranchArgs;
  const branchId = parsed.id;
  if (!branchId) return;

  setTimeout(() => {
    sendPlatformEvent(correlationId, {
      tagName: PlatformEventTag.BRANCH_CREATED,
      data: { branchId },
    });
  }, SIMULATED_ENGINE_DELAY_MS);
};
