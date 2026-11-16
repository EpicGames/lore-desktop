// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import {
  afterEach,
  assert,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { loreRevisionHistory } from "./loreRevisionHistory";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const REPO_PATH = "/repo";

const entryEvent = (revision = "rev-abc"): LoreEvent =>
  ({
    tag: LoreEventTag.REVISION_HISTORY_ENTRY,
    data: { revision },
  }) as unknown as LoreEvent;

const awaitLoreInvokeMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
  isAbortError: (err: unknown) =>
    err instanceof Error && err.name === "AbortError",
}));

// Replay events through onEvent (as the real awaitLoreInvoke does while the
// command streams), then reject — simulating a walk that emits some entries
// and then fails.
const streamThenReject = (events: LoreEvent[], message: string) => {
  awaitLoreInvokeMock.mockImplementation(
    (options: AwaitLoreInvokeOptions<unknown>) => {
      for (const event of events) {
        options.onEvent?.(event);
      }
      return Promise.reject(new Error(message));
    }
  );
};

beforeEach(() => {
  awaitLoreInvokeMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

// Unique repo/branch per run + force:true so the loreQueue cache never returns
// a previous run's result.
let runCounter = 0;
const run = () => {
  runCounter++;
  const dispatch = vi.fn();
  const getState = vi.fn();
  return loreRevisionHistory({
    repositoryId: `repo-${runCounter}`,
    branch: `branch-${runCounter}`,
    path: REPO_PATH,
    force: true,
  })(dispatch, getState, undefined);
};

describe("loreRevisionHistory tolerance", () => {
  it("keeps the partial list (fulfills) when entries streamed before a 'Not found'", async () => {
    streamThenReject([entryEvent(), entryEvent()], "Not found");

    const action = await run();

    expect(loreRevisionHistory.fulfilled.match(action)).toBe(true);
  });

  it("surfaces the error (rejects) when 'Not found' arrives with no streamed entries", async () => {
    streamThenReject([], "Not found");

    const action = await run();

    assert(loreRevisionHistory.rejected.match(action));
    expect(action.error.message).toBe("Not found");
  });

  it("rejects on a non-'Not found' error even when entries streamed", async () => {
    streamThenReject([entryEvent()], "Permission denied");

    const action = await run();

    assert(loreRevisionHistory.rejected.match(action));
    expect(action.error.message).toBe("Permission denied");
  });
});

// Replay one page of entries per invoke, stopping at the first abort (as the
// real stream does), then resolve — or reject with an AbortError when the
// delta-stop fired, matching awaitLoreInvoke's cancellation contract.
const streamPages = (pages: LoreEvent[][]) => {
  let call = 0;
  awaitLoreInvokeMock.mockImplementation(
    (options: AwaitLoreInvokeOptions<unknown>) => {
      const events = pages[Math.min(call, pages.length - 1)];
      call++;
      for (const event of events) {
        if (options.signal?.aborted) break;
        options.onEvent?.(event);
      }
      return options.signal?.aborted
        ? Promise.reject(
            Object.assign(new Error("Aborted"), { name: "AbortError" })
          )
        : Promise.resolve({ status: 0 });
    }
  );
};

const PAGE = 2;

const runFrom = (opts: {
  knownHashes: string[];
  fromRevision: string;
  date?: number;
  surface?: "revisionsPage" | "branchExplorer";
}) => {
  runCounter++;
  const repositoryId = `repo-${runCounter}`;
  const branchKey = `branch-${runCounter}`;
  const state = {
    revisions: {
      list: opts.knownHashes.length
        ? {
            [repositoryId]: {
              [branchKey]: Object.fromEntries(
                opts.knownHashes.map((hash) => [hash, {}])
              ),
            },
          }
        : {},
      selectedRevisionsBranchId: null,
    },
    branches: { selectedBranchId: null },
  };
  const getState = vi.fn().mockReturnValue(state);
  // Runs nested thunks for real so a continuation dispatch shows up as a
  // second awaitLoreInvoke call.
  const dispatch = vi.fn((action: unknown) =>
    typeof action === "function"
      ? (action as (d: unknown, g: unknown, e: unknown) => unknown)(
          dispatch,
          getState,
          undefined
        )
      : action
  );
  return loreRevisionHistory({
    repositoryId,
    branchKey,
    path: REPO_PATH,
    fromRevision: opts.fromRevision,
    length: PAGE,
    force: true,
    ...(opts.date !== undefined ? { date: opts.date } : {}),
    ...(opts.surface ? { surface: opts.surface } : {}),
  })(dispatch, getState, undefined);
};

const signalOf = (callIndex: number) =>
  (
    awaitLoreInvokeMock.mock.calls[
      callIndex
    ][0] as AwaitLoreInvokeOptions<never>
  ).signal;

const anchorOf = (callIndex: number) =>
  (
    awaitLoreInvokeMock.mock.calls[callIndex][0] as AwaitLoreInvokeOptions<{
      revision?: string;
    }>
  ).args.loreLibArgs.revision;

describe("loreRevisionHistory delta-stop", () => {
  it("stops the walk and fulfills when a known hash arrives mid-stream", async () => {
    streamPages([[entryEvent("tip"), entryEvent("known"), entryEvent("more")]]);

    const action = await runFrom({
      knownHashes: ["known"],
      fromRevision: "tip",
    });

    expect(signalOf(0)?.aborted).toBe(true);
    assert(loreRevisionHistory.fulfilled.match(action));
    expect(action.payload).toEqual({ stoppedAtCache: true });
  });

  it("does not stop on the anchor revision even when it is cached", async () => {
    streamPages([[entryEvent("tip")]]);

    const action = await runFrom({ knownHashes: ["tip"], fromRevision: "tip" });

    expect(signalOf(0)?.aborted).toBe(false);
    assert(loreRevisionHistory.fulfilled.match(action));
    expect(action.payload).toEqual({ stoppedAtCache: false });
  });

  it("neither stops nor continues when nothing is cached", async () => {
    streamPages([[entryEvent("tip"), entryEvent("a")]]);

    const action = await runFrom({ knownHashes: [], fromRevision: "tip" });

    expect(signalOf(0)?.aborted).toBe(false);
    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(1);
    assert(loreRevisionHistory.fulfilled.match(action));
  });

  it("continues once from the last hash on a full page with no cache hit", async () => {
    streamPages([[entryEvent("tip"), entryEvent("a")], [entryEvent("a")]]);

    await runFrom({ knownHashes: ["old"], fromRevision: "tip" });

    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(2);
    expect(anchorOf(0)).toBe("tip");
    expect(anchorOf(1)).toBe("a");
  });

  // The branchExplorer tag only scopes cancellation; its tip reads still have
  // to close the gap to the cached region.
  it("continues on a full page for a branchExplorer-tagged read", async () => {
    streamPages([[entryEvent("tip"), entryEvent("a")], [entryEvent("a")]]);

    await runFrom({
      knownHashes: ["old"],
      fromRevision: "tip",
      surface: "branchExplorer",
    });

    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(2);
  });

  it("does not continue for a paginating revisionsPage read", async () => {
    streamPages([[entryEvent("tip"), entryEvent("a")]]);

    await runFrom({
      knownHashes: ["old"],
      fromRevision: "tip",
      surface: "revisionsPage",
    });

    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(1);
  });

  it("does not continue when a date cursor is set", async () => {
    streamPages([[entryEvent("tip"), entryEvent("a")]]);

    await runFrom({ knownHashes: ["old"], fromRevision: "tip", date: 1000 });

    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(1);
  });
});
