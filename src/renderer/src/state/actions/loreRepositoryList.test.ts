// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreRepositoryList } from "./loreRepositoryList";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const SERVER_URL = "lores://example.net";

// Measured on SDK 0.14.0: a transport failure emits COMPLETE status 28. Whether it reaches
// onEvent before the reject is a race — covered separately below.
const complete = (status: number): LoreEvent =>
  ({
    tag: LoreEventTag.COMPLETE,
    data: { status },
  }) as unknown as LoreEvent;

const awaitLoreInvokeMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

// Replays the terminal COMPLETE through onEvent, then rejects — exactly what
// the real awaitLoreInvoke does on a non-zero status.
const failListWith = (status: number, message: string) => {
  awaitLoreInvokeMock.mockImplementation(
    (options: AwaitLoreInvokeOptions<unknown>) => {
      options.onEvent?.(complete(status));
      return Promise.reject(new Error(message));
    }
  );
};

const invokedCalls = () =>
  awaitLoreInvokeMock.mock.calls.map((call) => call[0].args.loreLibCall);

const listEntry = (id: string, name: string): LoreEvent =>
  ({
    tag: LoreEventTag.REPOSITORY_LIST_ENTRY,
    data: { id, name },
  }) as unknown as LoreEvent;

// Streams entries through onEvent, then resolves — the success path the real
// awaitLoreInvoke takes once COMPLETE lands.
const listReturns = (...entries: LoreEvent[]) => {
  awaitLoreInvokeMock.mockImplementation(
    (options: AwaitLoreInvokeOptions<unknown>) => {
      entries.forEach((entry) => options.onEvent?.(entry));
      options.onEvent?.(complete(0));
      return Promise.resolve({ status: 0 });
    }
  );
};

beforeEach(() => {
  awaitLoreInvokeMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

const run = async () => {
  const dispatch = vi.fn();
  const getState = vi.fn();
  return loreRepositoryList({ serverUrl: SERVER_URL })(
    dispatch,
    getState,
    undefined
  );
};

describe("loreRepositoryList", () => {
  // The collector is read after the await resolves, so resolving on the invoke
  // reply (which races the streamed entries) can return a truncated list. This
  // flag is the only thing preventing that, and nothing else here asserts it.
  it("waits for COMPLETE so streamed entries cannot be truncated", async () => {
    listReturns(listEntry("1", "alpha"));

    await run();

    const listCall = awaitLoreInvokeMock.mock.calls.find(
      (call) => call[0].args.loreLibCall === "repositoryList"
    );
    expect(listCall?.[0].resolveOnComplete).toBe(true);
  });

  it("maps every streamed entry into the fulfilled payload", async () => {
    listReturns(listEntry("1", "alpha"), listEntry("2", "Epic/beta"));

    const action = await run();

    expect(loreRepositoryList.fulfilled.match(action)).toBe(true);
    expect(action.payload).toMatchObject([
      { id: "1", name: "alpha", repoPath: "alpha" },
      { id: "2", name: "Epic/beta", repoPath: "Epic/beta" },
    ]);
  });

  // A server that returns nothing is a legitimate success, not a failure to
  // retry or a login prompt (ref 20892: the UEFN remote does exactly this).
  it("resolves empty without attempting a login when the server has no repos", async () => {
    listReturns();

    const action = await run();

    expect(loreRepositoryList.fulfilled.match(action)).toBe(true);
    expect(action.payload).toEqual([]);
    expect(invokedCalls()).toEqual(["repositoryList"]);
  });

  it("does not open interactive login when the server is unreachable", async () => {
    failListWith(28, "Lore error 28: Disconnected from server");

    const action = await run();

    expect(invokedCalls()).toEqual(["repositoryList"]);
    expect(loreRepositoryList.rejected.match(action)).toBe(true);
  });

  // COMPLETE can be lost entirely (see classifyRepositoryListFailure), so the
  // no-login guarantee must not depend on winning that race.
  it("does not open interactive login when no COMPLETE event arrives", async () => {
    awaitLoreInvokeMock.mockRejectedValue(
      new Error("Disconnected from server")
    );

    const action = await run();

    expect(invokedCalls()).toEqual(["repositoryList"]);
    expect(loreRepositoryList.rejected.match(action)).toBe(true);
  });

  it("tags an unreachable failure so the page can tell it from other errors", async () => {
    failListWith(28, "Lore error 28: Disconnected from server");

    const action = await run();

    expect(loreRepositoryList.rejected.match(action)).toBe(true);
    expect(action.error.code).toBe("unreachable");
    expect(action.error.message).toBe(
      "Lore error 28: Disconnected from server"
    );
  });

  it("tags a failure that is neither network nor auth as other", async () => {
    failListWith(-1, "Internal error");

    const action = await run();

    expect(action.error.code).toBe("other");
  });

  it("still opens interactive login when the credential is missing", async () => {
    failListWith(-1, "Failed to connect: No token stored");

    await run();

    expect(invokedCalls()).toContain("authLoginInteractive");
  });

  it("opens interactive login when the server refuses the cached credential", async () => {
    failListWith(17, "Lore error 17: Not authorized to access repository");

    await run();

    expect(invokedCalls()).toContain("authLoginInteractive");
  });

  // A server the user genuinely cannot access returns 17 again after login; a
  // second prompt would start a loop.
  it("retries the list only once when login does not clear the refusal", async () => {
    awaitLoreInvokeMock.mockImplementation(
      (options: AwaitLoreInvokeOptions<unknown>) => {
        const { loreLibCall } = options.args as { loreLibCall: string };
        if (loreLibCall === "authLoginInteractive") {
          return Promise.resolve({ status: 0 });
        }
        options.onEvent?.(complete(17));
        return Promise.reject(
          new Error("Lore error 17: Not authorized to access repository")
        );
      }
    );

    const action = await run();

    expect(invokedCalls()).toEqual([
      "repositoryList",
      "authLoginInteractive",
      "repositoryList",
    ]);
    expect(loreRepositoryList.rejected.match(action)).toBe(true);
  });

  it("surfaces the original failure when the login does not complete", async () => {
    awaitLoreInvokeMock.mockImplementation(
      (options: AwaitLoreInvokeOptions<unknown>) => {
        const { loreLibCall } = options.args as { loreLibCall: string };
        if (loreLibCall === "authLoginInteractive") {
          return Promise.reject(new Error("no auth endpoint available"));
        }
        options.onEvent?.(complete(17));
        return Promise.reject(
          new Error(
            "Lore error 17: Not authorized to access repository\n    at /Users/ci-user/work/Lore/lore-transport/src/connection.rs:367:32"
          )
        );
      }
    );

    const action = await run();

    expect(loreRepositoryList.rejected.match(action)).toBe(true);
    expect(action.error.message).toBe(
      "Lore error 17: Not authorized to access repository"
    );
    expect(action.error.message).not.toContain("ci-user");
  });

  it("never surfaces the Rust source trail when the post-login retry fails", async () => {
    const rustTrail =
      "Disconnected from server\n  at /Users/ci-user/work/Lore/lore-transport/src/grpc/mod.rs:588:24";
    awaitLoreInvokeMock.mockImplementation(
      (options: AwaitLoreInvokeOptions<unknown>) => {
        const { loreLibCall } = options.args as { loreLibCall: string };
        if (loreLibCall === "authLoginInteractive") {
          return Promise.resolve({ status: 0 });
        }
        const isRetry =
          invokedCalls().filter((call) => call === "repositoryList").length > 1;
        // First attempt: no cached credential, so the login retry is taken.
        // Retry: the server has since gone unreachable, trail and all.
        options.onEvent?.(complete(isRetry ? 28 : -1));
        return Promise.reject(
          new Error(isRetry ? rustTrail : "Failed to connect: No token stored")
        );
      }
    );

    const action = await run();

    expect(loreRepositoryList.rejected.match(action)).toBe(true);
    expect(action.error.message).not.toContain("ci-user");
  });
});
