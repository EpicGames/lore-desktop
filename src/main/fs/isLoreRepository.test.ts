// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it, vi } from "vitest";

import { isLoreRepository } from "./isLoreRepository";

const { repositoryStatus } = vi.hoisted(() => ({
  repositoryStatus: vi.fn(),
}));

vi.mock("@lore-vcs/sdk", () => ({ lore: { repositoryStatus } }));

function withEvents(events: Array<{ tag: number; data?: unknown }>) {
  repositoryStatus.mockReturnValue({
    asyncIter: async function* () {
      yield* events;
    },
  });
}

describe("isLoreRepository", () => {
  it("asks only for a revision-only status, not a full diff", async () => {
    withEvents([{ tag: LoreEventTag.COMPLETE, data: { status: 0 } }]);

    await isLoreRepository("/repos/game");

    expect(repositoryStatus).toHaveBeenCalledWith(
      { repositoryPath: "/repos/game" },
      { staged: false, revisionOnly: true }
    );
  });

  it("is true when the status completes clean", async () => {
    withEvents([{ tag: LoreEventTag.COMPLETE, data: { status: 0 } }]);

    expect(await isLoreRepository("/repos/game")).toBe(true);
  });

  it("is false when the status completes with an error", async () => {
    withEvents([{ tag: LoreEventTag.COMPLETE, data: { status: 1 } }]);

    expect(await isLoreRepository("/repos/game")).toBe(false);
  });

  // Not swallowed to false: isRepositoryWithTimeout treats a rejection here
  // as inconclusive, distinct from a confirmed "not a repository".
  it("propagates when the SDK call throws", async () => {
    repositoryStatus.mockImplementation(() => {
      throw new Error("boom");
    });

    await expect(isLoreRepository("/repos/game")).rejects.toThrow("boom");
  });
});
