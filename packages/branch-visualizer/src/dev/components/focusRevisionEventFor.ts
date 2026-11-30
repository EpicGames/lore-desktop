// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { PlatformEventTag } from "../../types/platformEvents";

import type { PlatformEvent } from "../../types/platformEvents";
import type { IMockFixture } from "../utils/fixtures/types.js";

export const focusRevisionEventFor = (
  fixture: IMockFixture,
  branchId: string,
  revisionId?: string
): PlatformEvent => {
  const branch = fixture.branches[branchId];
  if (!branch) {
    throw new Error(`fixture ${fixture.id} has no branch ${branchId}`);
  }
  return {
    tagName: PlatformEventTag.FOCUS_REVISION,
    data: { branchId, revisionId: revisionId ?? branch.latest },
  };
};
