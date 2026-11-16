// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it } from "vitest";

import {
  AUTH_USER_INFO_TAG,
  BRANCH_INFO_TAG,
  BRANCH_LIST_BEGIN_TAG,
  BRANCH_LIST_END_TAG,
  BRANCH_LIST_ENTRY_TAG,
  COMPLETE_TAG,
  LOCATION_LOCAL,
  LOCATION_REMOTE,
  METADATA_TAG,
  REVISION_HISTORY_ENTRY_TAG,
  REVISION_INFO_TAG,
} from "../upstreamTags";

// The visualizer's ipcMiddleware dispatches on `event.tag === LoreEventTag.*`
// from the same @lore-vcs/sdk the in-process branch-visualizer is built
// against. If these tags drift from that enum (e.g. hardcoded
// REVISION_HISTORY_ENTRY 158 when the SDK moved it to 165), every emitted
// event of that tag is dropped and the graph renders empty. This test would
// fail loudly if anyone re-hardcodes a stale value.
describe("upstreamTags stay aligned with the SDK LoreEventTag enum", () => {
  it("matches every lore-event tag the adapter emits", () => {
    expect(COMPLETE_TAG).toBe(LoreEventTag.COMPLETE);
    expect(METADATA_TAG).toBe(LoreEventTag.METADATA);
    expect(AUTH_USER_INFO_TAG).toBe(LoreEventTag.AUTH_USER_INFO);
    expect(BRANCH_LIST_BEGIN_TAG).toBe(LoreEventTag.BRANCH_LIST_BEGIN);
    expect(BRANCH_LIST_ENTRY_TAG).toBe(LoreEventTag.BRANCH_LIST_ENTRY);
    expect(BRANCH_LIST_END_TAG).toBe(LoreEventTag.BRANCH_LIST_END);
    expect(BRANCH_INFO_TAG).toBe(LoreEventTag.BRANCH_INFO);
    expect(REVISION_INFO_TAG).toBe(LoreEventTag.REVISION_INFO);
    expect(REVISION_HISTORY_ENTRY_TAG).toBe(
      LoreEventTag.REVISION_HISTORY_ENTRY
    );
  });

  it("matches the branch-location codes", () => {
    expect(LOCATION_LOCAL).toBe(LoreBranchLocation.LOCAL);
    expect(LOCATION_REMOTE).toBe(LoreBranchLocation.REMOTE);
  });
});
