// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Drives the real read registry and the real loreQueue: the whole point of the
// trigger is which runs it declines to abort, and mocking either would assert
// the predicate against itself.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { cancelSupersededStatusReads } from "./cancelSupersededStatusReads";
import { enqueueLoreCall } from "./loreQueue";
import { cancelReads, registerCancellableRead } from "./loreReadCancellation";

const REPO = "/repo";

let keyCounter = 0;
// loreQueue has no reset hook, so every test needs keys of its own.
const uniqueKey = (label: string) => `${label}:${(keyCounter += 1)}`;

const makeDeferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const registerStatusRead = (queueKey: string, repositoryPath = REPO) => {
  const abort = vi.fn();
  registerCancellableRead("repositoryStatus", {
    abort,
    repositoryPath,
    queueKey,
  });
  return abort;
};

beforeEach(() => {
  cancelReads("repositoryStatus");
});

describe("cancelSupersededStatusReads", () => {
  it("cancels a superseded read nobody else is waiting on", () => {
    const losingKey = uniqueKey("repoWide");
    const abort = registerStatusRead(losingKey);

    cancelSupersededStatusReads(REPO, uniqueKey("scoped"));

    expect(abort).toHaveBeenCalledOnce();
    expect(abort).toHaveBeenCalledWith("superseded");
  });

  it("spares the run the superseding load is about to join", () => {
    const sharedKey = uniqueKey("same");
    const abort = registerStatusRead(sharedKey);

    cancelSupersededStatusReads(REPO, sharedKey);

    expect(abort).not.toHaveBeenCalled();
  });

  it("spares a run another caller joined", async () => {
    const key = uniqueKey("joined");
    const d = makeDeferred<string>();

    let abort: ReturnType<typeof vi.fn> | undefined;
    const run = enqueueLoreCall(key, () => {
      // Where a real status read registers — inside the run, so its own queue
      // item is gone and only genuine joiners are counted.
      abort = registerStatusRead(key);
      return d.promise;
    });
    // The fs watcher asking the identical statusArgs: not superseded by a load.
    const joiner = enqueueLoreCall(key, () => d.promise);

    await Promise.resolve();
    cancelSupersededStatusReads(REPO, uniqueKey("scoped"));

    expect(abort).toBeDefined();
    expect(abort).not.toHaveBeenCalled();

    d.resolve("done");
    await Promise.all([run, joiner]);
  });

  it("leaves another repository's reads to the repo-switch trigger", () => {
    const abort = registerStatusRead(uniqueKey("other"), "/other-repo");

    cancelSupersededStatusReads(REPO, uniqueKey("scoped"));

    expect(abort).not.toHaveBeenCalled();
  });

  it("tolerates a trailing separator on the superseding load's path", () => {
    const abort = registerStatusRead(uniqueKey("repoWide"));

    cancelSupersededStatusReads(`${REPO}/`, uniqueKey("scoped"));

    expect(abort).toHaveBeenCalledOnce();
  });
});
