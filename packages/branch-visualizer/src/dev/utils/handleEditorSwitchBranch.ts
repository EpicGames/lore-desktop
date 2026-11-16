// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { getActiveFixture } from "./fixtures/registry.js";
import { sendPlatformEvent } from "./mockBridge";
import { PlatformEventTag } from "../../types/platformEvents";

interface IEditorSwitchBranchArgs {
  id?: string;
}

const SIMULATED_ENGINE_DELAY_MS = 100;

export const handleEditorSwitchBranch = (
  correlationId: string,
  args: string
) => {
  const parsed = JSON.parse(args || "{}") as IEditorSwitchBranchArgs;
  const branch = parsed.id ? getActiveFixture().branches[parsed.id] : null;
  const revisionId = branch?.latest || branch?.latestRemote;
  if (!branch || !revisionId) return;

  setTimeout(() => {
    sendPlatformEvent(correlationId, {
      tagName: PlatformEventTag.BRANCH_SWITCHED,
      data: { branchId: branch.id, revisionId },
    });
  }, SIMULATED_ENGINE_DELAY_MS);
};
