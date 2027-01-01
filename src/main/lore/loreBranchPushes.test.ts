// SPDX-FileCopyrightText: 2027 TheAngryPit
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createLoreBranchPushSubscription } from "./loreBranchPushes";

const sdk = vi.hoisted(() => ({
  repositoryConfigGet: vi.fn(),
  notificationSubscribe: vi.fn(),
  notificationUnsubscribe: vi.fn(),
}));
vi.mock("@lore-vcs/sdk", () => ({ lore: sdk }));
vi.mock("electron-log", () => ({ default: { warn: vi.fn() } }));

function events(...items: unknown[]) {
  return {
    asyncIter: async function* () {
      yield* items;
    },
  };
}

function config(value?: string, status = 0) {
  return {
    collectAsync: async () => [
      ...(value === undefined
        ? []
        : [
            {
              tag: LoreEventTag.REPOSITORY_CONFIG_GET,
              data: { key: "remote_url", value },
            },
          ]),
      { tag: LoreEventTag.COMPLETE, data: { status } },
    ],
  };
}

describe("branch notifications at repository open", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sdk.notificationSubscribe.mockReturnValue(events());
    sdk.notificationUnsubscribe.mockReturnValue(events());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it.each(["lores://localhost", " URCS://LOCALHOST/ ", "", undefined])(
    "leaves %j idle without retries or teardown",
    async (value) => {
      sdk.repositoryConfigGet.mockReturnValue(config(value));
      const pushes = createLoreBranchPushSubscription(vi.fn());
      pushes.open("local");
      await vi.advanceTimersByTimeAsync(310000);
      await pushes.close();
      expect(sdk.notificationSubscribe).not.toHaveBeenCalled();
      expect(sdk.notificationUnsubscribe).not.toHaveBeenCalled();
      expect(sdk.repositoryConfigGet).toHaveBeenCalledWith(
        expect.objectContaining({ repositoryPath: "local", offline: true }),
        { key: "remote_url" }
      );
    }
  );

  it.each(["lores://localhost:41337", "lores://team.example"])(
    "reconciles and forwards pushes after retry for %s",
    async (url) => {
      sdk.repositoryConfigGet.mockReturnValue(config(url));
      sdk.notificationSubscribe
        .mockReturnValueOnce(events())
        .mockReturnValueOnce(
          events(
            { tag: LoreEventTag.NOTIFICATION_SUBSCRIBED },
            {
              tag: LoreEventTag.NOTIFICATION_BRANCH_PUSHED,
              data: { branch: "main", revision: "abc", revisionNumber: 7 },
            }
          )
        );
      const send = vi.fn();
      const pushes = createLoreBranchPushSubscription(send);
      pushes.open("remote");
      await vi.advanceTimersByTimeAsync(8001);
      expect(send.mock.calls.map(([batch]) => batch)).toEqual([
        { repositoryPath: "remote", overflowed: true, pushes: [] },
        {
          repositoryPath: "remote",
          pushes: [{ branch: "main", revision: "abc", revisionNumber: 7 }],
        },
      ]);
      await pushes.close();
      expect(sdk.notificationUnsubscribe).toHaveBeenCalledOnce();
    }
  );

  it("does not suppress a remote when the config read fails", async () => {
    sdk.repositoryConfigGet.mockImplementation(() => {
      throw new Error("busy");
    });
    const pushes = createLoreBranchPushSubscription(vi.fn());
    pushes.open("unknown");
    await vi.advanceTimersByTimeAsync(1);
    expect(sdk.notificationSubscribe).toHaveBeenCalledOnce();
    await pushes.close();
  });

  it("keeps notifications enabled after a nonzero config status", async () => {
    sdk.repositoryConfigGet.mockReturnValue(config(undefined, 1));
    const pushes = createLoreBranchPushSubscription(vi.fn());
    pushes.open("unknown");
    await vi.advanceTimersByTimeAsync(1);
    expect(sdk.notificationSubscribe).toHaveBeenCalledOnce();
    await pushes.close();
  });

  it("drains the pending check without opening a stream after close", async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    sdk.repositoryConfigGet.mockReturnValue({
      collectAsync: async () => {
        await pending;
        return config("lores://team.example").collectAsync();
      },
    });
    const pushes = createLoreBranchPushSubscription(vi.fn());
    pushes.open("old");
    const drained = pushes.closeWithin(20000);
    await vi.advanceTimersByTimeAsync(10);
    finish();
    expect(await drained).toBe(true);
    expect(sdk.notificationSubscribe).not.toHaveBeenCalled();
    expect(sdk.notificationUnsubscribe).not.toHaveBeenCalled();
  });

  it("rechecks a local repository linked to a server on reopen", async () => {
    sdk.repositoryConfigGet
      .mockReturnValueOnce(config("lores://localhost"))
      .mockReturnValueOnce(config("lore://127.0.0.1:41337"));
    const pushes = createLoreBranchPushSubscription(vi.fn());
    pushes.open("repo");
    await vi.advanceTimersByTimeAsync(1);
    await pushes.close();
    pushes.open("repo");
    await vi.advanceTimersByTimeAsync(1);
    expect(sdk.notificationSubscribe).toHaveBeenCalledOnce();
    await pushes.close();
  });
});
