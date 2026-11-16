// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setActiveFixtureId } from "./fixtures/registry.js";
import { handleLoreRevisionInfo } from "./handleLoreRevisionInfo.js";
import { mockTransport } from "./mockBridge.js";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

const CURRENT_REVISION = "01b0000000000000000000000000aa02";
const PROBED_REVISION =
  "aff090199ab757679bd5e6351f695704787d3d87a710c74524e76c8af50dc8c7";
const PROBED_BRANCH = "01800000000000000000000000000005";

const installBridge = () => {
  const enqueueCommand = vi.fn();
  mockTransport.connect(enqueueCommand);
  return () =>
    enqueueCommand.mock.calls.map(
      (call) => (call[0] as { event: LoreEvent }).event
    );
};

describe("handleLoreRevisionInfo", () => {
  let events: () => LoreEvent[];

  beforeEach(() => {
    setActiveFixtureId("default");
    events = installBridge();
  });

  afterEach(() => {
    mockTransport.disconnect();
  });

  it("a request carrying Revision replies with that fixture revision and its branch metadata before COMPLETE", () => {
    handleLoreRevisionInfo(
      "cmd",
      JSON.stringify({ Revision: PROBED_REVISION })
    );

    const tags = events().map((event) => event.tag);
    const infoIndex = tags.indexOf(LoreEventTag.REVISION_INFO);
    const metadataIndex = tags.indexOf(LoreEventTag.METADATA);
    const completeIndex = tags.indexOf(LoreEventTag.COMPLETE);
    expect(infoIndex).toBeGreaterThanOrEqual(0);
    expect(metadataIndex).toBeGreaterThan(infoIndex);
    expect(completeIndex).toBeGreaterThan(metadataIndex);

    const info = events()[infoIndex];
    expect(info.tag === LoreEventTag.REVISION_INFO && info.data.revision).toBe(
      PROBED_REVISION
    );
    const metadata = events()[metadataIndex];
    expect(
      metadata.tag === LoreEventTag.METADATA && {
        key: metadata.data.key,
        branch: metadata.data.value.data,
      }
    ).toEqual({ key: "branch", branch: PROBED_BRANCH });
  });

  it("a request without one replies with the current revision as today", () => {
    handleLoreRevisionInfo("cmd", "{}");

    const tags = events().map((event) => event.tag);
    expect(tags).toEqual([
      LoreEventTag.REVISION_INFO,
      LoreEventTag.COMPLETE,
      LoreEventTag.END,
    ]);
    const info = events()[0];
    expect(info.tag === LoreEventTag.REVISION_INFO && info.data.revision).toBe(
      CURRENT_REVISION
    );
  });
});
