// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it, vi } from "vitest";

import { loreResolveCurrentUser } from "./loreResolveCurrentUser";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

let events: LoreEvent[] = [];
const awaitLoreInvokeMock = vi.fn(
  (options: AwaitLoreInvokeOptions<unknown>) => {
    events.forEach((event) => options.onEvent?.(event));
    return Promise.resolve({ status: 0 });
  }
);

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

// Distinct repository ids: the call is cached per id for a minute.
const run = (repositoryId: string) =>
  loreResolveCurrentUser({ path: "/repo", repositoryId })(
    (() => undefined) as never,
    (() => ({})) as never,
    undefined
  );

describe("loreResolveCurrentUser", () => {
  it("returns the signed-in user's id and name", async () => {
    events = [
      {
        tag: LoreEventTag.AUTH_USER_INFO,
        data: { id: "user-alice", name: "Alice" },
      } as unknown as LoreEvent,
    ];

    const result = await run("repo-a");

    expect(result.payload).toEqual({ id: "user-alice", name: "Alice" });
    expect(awaitLoreInvokeMock.mock.calls[0][0].resolveOnComplete).toBe(true);
  });

  it("returns null when lore reports no user", async () => {
    events = [];

    const result = await run("repo-b");

    expect(result.payload).toBeNull();
  });
});
