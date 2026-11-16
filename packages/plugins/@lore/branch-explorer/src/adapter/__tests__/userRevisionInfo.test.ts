// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createRevisionByHashIndex } from "../revisionByHashIndex";
import { REVISION_INFO_TAG } from "../upstreamTags";
import {
  CURRENT_USER_WAIT_MS,
  createRevisionInfoHandler,
  createUserInfoHandler,
} from "../userRevisionInfo";

import type { LoreEventSink } from "../shortCircuits";
import type { UpstreamEvent } from "../upstreamEvents";
import type { Revision } from "@lore-vcs/desktop-plugins-sdk";

const tick = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

interface Captured {
  commandId: string;
  event: UpstreamEvent;
}

const makeSink = (): { emit: LoreEventSink; captured: Captured[] } => {
  const captured: Captured[] = [];
  const emit: LoreEventSink = (commandId, event) =>
    captured.push({ commandId, event });
  return { emit, captured };
};

const tagNames = (captured: Captured[]): string[] =>
  captured.map((c) => c.event.tagName);

type UsersResult = Readonly<Record<string, { readonly name: string } | null>>;

describe("createUserInfoHandler", () => {
  it("emits an authUserInfo event per resolved user then complete", async () => {
    const { emit, captured } = makeSink();
    const call = vi.fn(
      async (_key: string, _args: unknown): Promise<UsersResult> => ({
        u1: { name: "Alice" },
        u2: { name: "Bob" },
      })
    );
    const log = { info: vi.fn() };
    const { handler } = createUserInfoHandler({
      commands: { call } as never,
      data: {} as never,
      emit,
      log,
    });

    handler("c1", { Ids: ["u1", "u2"] });
    await tick();

    expect(call).toHaveBeenCalledWith("repository.users", {
      userIds: ["u1", "u2"],
    });
    expect(tagNames(captured)).toEqual([
      "authUserInfo",
      "authUserInfo",
      "complete",
    ]);
    expect(captured[0].event.tag).toBe(8);
    expect(captured[0].event.data).toEqual({ id: "u1", name: "Alice" });
    expect(captured[1].event.data).toEqual({ id: "u2", name: "Bob" });
    expect(log.info).not.toHaveBeenCalled();
  });

  it("skips unresolvable (null) users and still emits complete", async () => {
    const { emit, captured } = makeSink();
    const call = vi.fn(
      async (_key: string, _args: unknown): Promise<UsersResult> => ({
        u1: { name: "Alice" },
        u2: null,
      })
    );
    const log = { info: vi.fn() };
    const { handler } = createUserInfoHandler({
      commands: { call } as never,
      data: {} as never,
      emit,
      log,
    });

    handler("c1", { Ids: ["u1", "u2"] });
    await tick();

    expect(tagNames(captured)).toEqual(["authUserInfo", "complete"]);
    expect(captured[0].event.data).toEqual({ id: "u1", name: "Alice" });
  });
});

// The id-less call is the visualizer's current-user probe. The host key is
// replay-1: data.on fires with the current value (here synchronously, the
// harsher case) and again on every change.
describe("createUserInfoHandler current-user probe", () => {
  const ALICE = { id: "user-alice", name: "Alice" };

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const flush = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(0);
  };

  const setup = (initial: unknown) => {
    let current = initial;
    const subscribers = new Set<(value: unknown) => void>();
    const disposeSub = vi.fn();
    const get = vi.fn(async () => current);
    const on = vi.fn((_key: string, cb: (value: unknown) => void) => {
      subscribers.add(cb);
      cb(current);
      return {
        dispose: () => {
          subscribers.delete(cb);
          disposeSub();
        },
      };
    });
    const publish = (value: unknown): void => {
      current = value;
      for (const cb of [...subscribers]) cb(value);
    };
    const { emit, captured } = makeSink();
    const call = vi.fn(async () => ({}));
    const log = { info: vi.fn() };
    const result = createUserInfoHandler({
      commands: { call } as never,
      data: { get, on } as never,
      emit,
      log,
    });
    return {
      ...result,
      captured,
      call,
      get,
      on,
      log,
      publish,
      disposeSub,
      subscribers,
    };
  };

  it("answers at once with the user known at probe time, without subscribing", async () => {
    const h = setup(ALICE);

    h.handler("c3", undefined);
    await flush();

    expect(h.get).toHaveBeenCalledWith("repository.currentUser");
    expect(h.on).not.toHaveBeenCalled();
    expect(h.call).not.toHaveBeenCalled();
    expect(tagNames(h.captured)).toEqual(["authUserInfo", "complete"]);
    expect(h.captured.every((c) => c.commandId === "c3")).toBe(true);
    expect(h.captured[0].event.data).toEqual(ALICE);
  });

  it("stays open while the user is unknown and answers when the host learns it", async () => {
    const h = setup(null);

    h.handler("c3", undefined);
    await flush();
    expect(h.on).toHaveBeenCalledWith(
      "repository.currentUser",
      expect.any(Function)
    );
    expect(h.captured).toEqual([]);

    await vi.advanceTimersByTimeAsync(5_000);
    h.publish(ALICE);
    await flush();

    expect(tagNames(h.captured)).toEqual(["authUserInfo", "complete"]);
    expect(h.captured[0].event.data).toEqual(ALICE);
    expect(h.disposeSub).toHaveBeenCalledTimes(1);
    expect(h.subscribers.size).toBe(0);

    // The bound no longer applies once answered.
    await vi.advanceTimersByTimeAsync(CURRENT_USER_WAIT_MS);
    expect(tagNames(h.captured)).toEqual(["authUserInfo", "complete"]);
  });

  it("ignores a malformed user and keeps waiting", async () => {
    const h = setup(null);

    h.handler("c3", undefined);
    await flush();
    h.publish({ id: 42, name: "Alice" });
    await flush();

    expect(h.captured).toEqual([]);
  });

  it("emits only complete, logs and unsubscribes when no user arrives within the bound", async () => {
    const h = setup(null);

    h.handler("c3", undefined);
    await flush();
    await vi.advanceTimersByTimeAsync(CURRENT_USER_WAIT_MS - 1);
    expect(h.captured).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);

    expect(tagNames(h.captured)).toEqual(["complete"]);
    expect(h.log.info).toHaveBeenCalledTimes(1);
    expect(h.disposeSub).toHaveBeenCalledTimes(1);
  });

  it("emits nothing and unsubscribes when disposed while waiting", async () => {
    const h = setup(null);

    h.handler("c3", undefined);
    await flush();
    h.dispose();
    h.publish(ALICE);
    await vi.advanceTimersByTimeAsync(CURRENT_USER_WAIT_MS);

    expect(h.captured).toEqual([]);
    expect(h.disposeSub).toHaveBeenCalledTimes(1);
    expect(h.subscribers.size).toBe(0);
  });

  it("emits only complete when the key can be neither read nor subscribed", async () => {
    const h = setup(null);
    h.get.mockRejectedValue(new Error("denied"));
    h.on.mockImplementation(() => {
      throw new Error("denied");
    });

    h.handler("c3", undefined);
    await flush();

    expect(tagNames(h.captured)).toEqual(["complete"]);
  });
});

describe("createRevisionInfoHandler", () => {
  const REV = {
    revision: "h1",
    revisionNumber: 5,
    parent: ["p1", "0"],
    metadata: {},
  } as unknown as Revision;

  it("emits revisionInfo metadata + complete for a resolvable revision", async () => {
    const { emit, captured } = makeSink();
    const hashIndex = createRevisionByHashIndex();
    hashIndex.record("h1", "b1");
    const dataGet = vi.fn(
      async (_key: string, _args?: unknown): Promise<readonly Revision[]> => [
        REV,
      ]
    );
    const log = { info: vi.fn() };
    const handler = createRevisionInfoHandler({
      data: { get: dataGet } as never,
      hashIndex,
      emit,
      log,
    });

    handler("c1", { Revision: "h1" });
    await tick();

    expect(dataGet).toHaveBeenCalledWith("repository.revisions", {
      branchId: "b1",
    });
    expect(tagNames(captured)).toEqual(["revisionInfo", "complete"]);
    // Sourced from the SDK enum so the assertion can't drift across SDK bumps.
    expect(captured[0].event.tag).toBe(REVISION_INFO_TAG);
    expect(captured[0].event.data).toEqual({
      revision: "h1",
      revisionNumber: 5,
      parent: ["p1", "0"],
    });
    expect(log.info).not.toHaveBeenCalled();
  });

  it("emits only complete and logs when the hash is not in the index", async () => {
    const { emit, captured } = makeSink();
    const hashIndex = createRevisionByHashIndex();
    const dataGet = vi.fn(
      async (_key: string, _args?: unknown): Promise<readonly Revision[]> => [
        REV,
      ]
    );
    const log = { info: vi.fn() };
    const handler = createRevisionInfoHandler({
      data: { get: dataGet } as never,
      hashIndex,
      emit,
      log,
    });

    handler("c2", { Revision: "hX" });
    await tick();

    expect(dataGet).not.toHaveBeenCalled();
    expect(tagNames(captured)).toEqual(["complete"]);
    expect(log.info).toHaveBeenCalledTimes(1);
  });

  it("emits only complete and logs for an id-less call (no Revision)", async () => {
    const { emit, captured } = makeSink();
    const hashIndex = createRevisionByHashIndex();
    hashIndex.record("h1", "b1");
    const dataGet = vi.fn(
      async (_key: string, _args?: unknown): Promise<readonly Revision[]> => [
        REV,
      ]
    );
    const log = { info: vi.fn() };
    const handler = createRevisionInfoHandler({
      data: { get: dataGet } as never,
      hashIndex,
      emit,
      log,
    });

    handler("c3", undefined);
    await tick();

    expect(dataGet).not.toHaveBeenCalled();
    expect(tagNames(captured)).toEqual(["complete"]);
    expect(log.info).toHaveBeenCalledTimes(1);
  });

  it("emits only complete when the resolved branch no longer holds the revision", async () => {
    const { emit, captured } = makeSink();
    const hashIndex = createRevisionByHashIndex();
    hashIndex.record("h1", "b1");
    const dataGet = vi.fn(
      async (_key: string, _args?: unknown): Promise<readonly Revision[]> => []
    );
    const log = { info: vi.fn() };
    const handler = createRevisionInfoHandler({
      data: { get: dataGet } as never,
      hashIndex,
      emit,
      log,
    });

    handler("c4", { Revision: "h1" });
    await tick();

    expect(dataGet).toHaveBeenCalledWith("repository.revisions", {
      branchId: "b1",
    });
    expect(tagNames(captured)).toEqual(["complete"]);
    expect(log.info).toHaveBeenCalledTimes(1);
  });
});
