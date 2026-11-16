// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { sendPlatformEvent } from "./mockBridge";
import { PlatformEventTag } from "../../types/platformEvents";

interface IEditorRevisionSyncArgs {
  revisionId?: string;
}

const SIMULATED_ENGINE_DELAY_MS = 100;

export const handleEditorRevisionSync = (
  correlationId: string,
  args: string
) => {
  const parsed = JSON.parse(args || "{}") as IEditorRevisionSyncArgs;
  const revisionId = parsed.revisionId;
  if (!revisionId) return;

  setTimeout(() => {
    sendPlatformEvent(correlationId, {
      tagName: PlatformEventTag.BRANCH_SYNCED,
      data: { revisionId },
    });
  }, SIMULATED_ENGINE_DELAY_MS);
};
