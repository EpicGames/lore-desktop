// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreBranchLocation, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { registerFixture, setActiveFixtureId } from "./fixtures/registry.js";
import { handleLoreBranchList } from "./handleLoreBranchList.js";
import { mockTransport } from "./mockBridge.js";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

const remoteOnlyPersonalFixture = {
  id: "remote-only-personal",
  label: "remote-only personal",
  users: { me: { id: "me", name: "Me" } },
  branches: {
    main: {
      id: "main",
      name: "main",
      parentId: "",
      branchPoint: "",
      category: "",
      latest: "m1",
      latestRemote: "m1",
      createdAt: 1,
      createdBy: { id: "me" },
      isCurrent: true,
    },
    pers: {
      id: "pers",
      name: "main-pers",
      parentId: "main",
      branchPoint: "m1",
      category: "personal",
      latest: "",
      latestRemote: "p1",
      createdAt: 2,
      createdBy: { id: "me" },
      isCurrent: false,
    },
  },
  revisions: {},
};

describe("handleLoreBranchList", () => {
  let enqueueCommand: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    enqueueCommand = vi.fn();
    mockTransport.connect(enqueueCommand);
    registerFixture(remoteOnlyPersonalFixture);
    setActiveFixtureId(remoteOnlyPersonalFixture.id);
  });

  afterEach(() => {
    setActiveFixtureId("default");
    mockTransport.disconnect();
  });

  it("a remote-only personal branch is emitted on the remote stream with its personal category", () => {
    handleLoreBranchList("cmd");

    const entries = enqueueCommand.mock.calls
      .map((call) => (call[0] as { event: LoreEvent }).event)
      .filter((event) => event.tag === LoreEventTag.BRANCH_LIST_ENTRY)
      .map((event) =>
        event.tag === LoreEventTag.BRANCH_LIST_ENTRY ? event.data : null
      );

    expect(
      entries.map((entry) => [entry?.location, entry?.id, entry?.category])
    ).toEqual([
      [LoreBranchLocation.LOCAL, "main", ""],
      [LoreBranchLocation.REMOTE, "main", ""],
      [LoreBranchLocation.REMOTE, "pers", "personal"],
    ]);
  });
});
