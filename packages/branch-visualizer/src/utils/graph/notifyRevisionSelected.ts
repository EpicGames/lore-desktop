// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type {
  RevisionSelectedHandler,
  SelectedRevision,
} from "../../types/contextMenu";

export const notifyRevisionSelected = (
  handler: RevisionSelectedHandler | undefined,
  selection: SelectedRevision | null
): void => {
  if (!handler) return;
  try {
    handler(selection);
  } catch (error) {
    console.error("Error in onRevisionSelected callback:", error);
  }
};
