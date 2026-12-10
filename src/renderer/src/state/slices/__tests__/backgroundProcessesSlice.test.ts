// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Rows are keyed per requestId, so two components dispatching the same thunk in
// one tick (the Branches tab and the header's branch switcher both fetch the
// branch list on mount) used to render two identical toast rows for the length
// of the fetch. They collapse into one row that survives until the last of the
// collapsed requests settles.

import reducer, {
  addBackgroundProcess,
  addBackgroundProcessCount,
  clearAllProcesses,
  dropLingeringBackgroundProcess,
  initialState,
  ProcessStatus,
  removeBackgroundProcess,
  revealBackgroundProcess,
  setBackgroundProcessProgress,
  setBackgroundProcessRequestCount,
} from "../backgroundProcessesSlice";

const running = (id: string, baseType = "lore/branchList") => ({
  id,
  baseType,
  status: ProcessStatus.RUNNING,
  messageKey: "branches.toast.fetching",
});

const failed = (id: string, errorMessage: string) => ({
  id,
  baseType: "lore/branchList",
  status: ProcessStatus.FAILED,
  messageKey: "branches.toast.fetching",
  errorMessage,
});

const add = <T extends { id: string }>(
  state: typeof initialState,
  ...payloads: T[]
) =>
  payloads.reduce(
    (current, payload) => reducer(current, addBackgroundProcess(payload)),
    state
  );

describe("backgroundProcessesSlice", () => {
  it("collapses concurrent requests of the same operation into one row", () => {
    const state = add(initialState, running("req-1"), running("req-2"));

    expect(state.processes).toEqual([
      { ...running("req-1"), requestIds: ["req-1", "req-2"] },
    ]);
  });

  it("keeps the collapsed row until the last request settles", () => {
    const state = add(initialState, running("req-1"), running("req-2"));

    const afterFirst = reducer(state, removeBackgroundProcess({ id: "req-1" }));
    expect(afterFirst.processes).toEqual([
      { ...running("req-1"), requestIds: ["req-2"] },
    ]);

    const afterLast = reducer(
      afterFirst,
      removeBackgroundProcess({ id: "req-2" })
    );
    expect(afterLast.processes).toEqual([]);
  });

  it("keeps distinct operations in their own rows", () => {
    const state = add(
      initialState,
      running("req-1"),
      running("req-2", "lore/revisionHistory")
    );

    expect(state.processes).toHaveLength(2);
  });

  it("keeps the same operation with a different message in its own row", () => {
    const state = add(
      initialState,
      { ...running("local"), messageKey: "branches.toast.fetching" },
      {
        ...running("remote"),
        messageKey: "branches.toast.fetchingRemote",
        isDeferred: true,
      }
    );

    expect(state.processes.map((p) => p.requestIds)).toEqual([
      ["local"],
      ["remote"],
    ]);
  });

  it("ignores a repeated requestId", () => {
    const state = add(initialState, running("req-1"), running("req-1"));

    expect(state.processes).toEqual([
      { ...running("req-1"), requestIds: ["req-1"] },
    ]);
  });

  // A failure and its still-running duplicate are different rows; two failures
  // reporting the same error are the same row, but two different errors both
  // deserve to be read.
  it("collapses identical failures and separates distinct ones", () => {
    const sameError = add(
      initialState,
      failed("req-1", "connection refused"),
      failed("req-2", "connection refused")
    );
    expect(sameError.processes).toEqual([
      {
        ...failed("req-1", "connection refused"),
        requestIds: ["req-1", "req-2"],
      },
    ]);

    const distinctErrors = add(
      initialState,
      failed("req-1", "connection refused"),
      failed("req-2", "not authorized")
    );
    expect(distinctErrors.processes).toHaveLength(2);
  });

  it("keeps a failure separate from a running row of the same operation", () => {
    const state = add(
      initialState,
      running("req-1"),
      failed("req-2", "connection refused")
    );

    expect(state.processes).toHaveLength(2);
  });
});

describe("backgroundProcessesSlice — progress", () => {
  // backgroundProcessesMiddleware seeds the starting phase at /pending, so a
  // progress-reporting row carries progress from birth.
  const switching = (id: string) => ({
    id,
    baseType: "lore/branchSwitch",
    status: ProcessStatus.RUNNING,
    messageKey: "branches.toast.switching",
    progress: { phase: "resolving" } as const,
  });

  const syncing = (id: string) => ({
    id,
    baseType: "lore/revisionSync",
    status: ProcessStatus.RUNNING,
    messageKey: "revisions.toast.syncing",
    progress: { phase: "resolving" } as const,
  });

  // Collapsing exists for interchangeable duplicate reads. Two concurrent
  // switches are not interchangeable: sharing a row would interleave two
  // event streams into one bar.
  it("never collapses two progress-reporting rows of the same operation", () => {
    const state = add(initialState, switching("req-1"), switching("req-2"));

    expect(state.processes).toHaveLength(2);
    expect(state.processes.map((process) => process.requestIds)).toEqual([
      ["req-1"],
      ["req-2"],
    ]);
  });

  it("still collapses duplicate rows that report no progress", () => {
    const state = add(initialState, running("req-1"), running("req-2"));

    expect(state.processes).toHaveLength(1);
  });

  it("keeps each concurrent row's progress to itself", () => {
    let state = add(initialState, switching("req-1"), switching("req-2"));
    state = reducer(
      state,
      setBackgroundProcessProgress({
        id: "req-1",
        progress: { phase: "writing", value: 25 },
      })
    );
    state = reducer(
      state,
      setBackgroundProcessProgress({
        id: "req-2",
        progress: { phase: "writing", value: 75 },
      })
    );

    expect(state.processes.map((process) => process.progress)).toEqual([
      { phase: "writing", value: 25 },
      { phase: "writing", value: 75 },
    ]);
  });

  it("stores progress on the row owning the requestId", () => {
    const state = reducer(
      add(initialState, switching("req-1")),
      setBackgroundProcessProgress({
        id: "req-1",
        progress: { phase: "writing", value: 40, filesDone: 2, filesTotal: 5 },
      })
    );

    expect(state.processes[0].progress).toEqual({
      phase: "writing",
      value: 40,
      filesDone: 2,
      filesTotal: 5,
    });
  });

  it("replaces the previous progress rather than merging into it", () => {
    const withFiles = reducer(
      add(initialState, switching("req-1")),
      setBackgroundProcessProgress({
        id: "req-1",
        progress: { phase: "writing", value: 40, filesDone: 2, filesTotal: 5 },
      })
    );

    const finishing = reducer(
      withFiles,
      setBackgroundProcessProgress({
        id: "req-1",
        progress: { phase: "finishing" },
      })
    );

    expect(finishing.processes[0].progress).toEqual({ phase: "finishing" });
  });

  // A sync that first switches branch yields two rows; each tracks its own
  // command, so progress on one must not leak into the other.
  it("keeps the switch and sync rows on separate progress", () => {
    let state = add(initialState, switching("req-1"), syncing("req-2"));
    state = reducer(
      state,
      setBackgroundProcessProgress({
        id: "req-1",
        progress: { phase: "finishing" },
      })
    );
    state = reducer(
      state,
      setBackgroundProcessProgress({
        id: "req-2",
        progress: { phase: "discovering" },
      })
    );

    expect(state.processes.map((process) => process.progress)).toEqual([
      { phase: "finishing" },
      { phase: "discovering" },
    ]);
  });

  it("ignores progress for a request no row stands for", () => {
    const state = add(initialState, switching("req-1"));

    expect(
      reducer(
        state,
        setBackgroundProcessProgress({
          id: "req-unknown",
          progress: { phase: "writing", value: 10 },
        })
      )
    ).toEqual(state);
  });

  it("keeps concurrent clones of different repositories on their own rows", () => {
    const clone = (id: string, repositoryName: string) => ({
      ...running(id, "lore/repositoryClone"),
      messageKey: "clone.toast.cloningRepository",
      messageParams: { repositoryName },
    });

    const state = add(initialState, clone("req-1", "a"), clone("req-2", "b"));

    expect(state.processes.map((p) => p.requestIds)).toEqual([
      ["req-1"],
      ["req-2"],
    ]);
  });

  // A background clone isn't tied to the open repo, so a repo switch must not
  // orphan its progress row.
  it("keeps clone rows when clearing processes on a repo switch", () => {
    const state = add(
      initialState,
      running("req-branch"),
      running("req-clone", "lore/repositoryClone")
    );

    expect(reducer(state, clearAllProcesses()).processes).toEqual([
      {
        ...running("req-clone", "lore/repositoryClone"),
        requestIds: ["req-clone"],
      },
    ]);
  });
});

describe("backgroundProcessesSlice — counts", () => {
  const loading = (id: string, extra: Record<string, unknown> = {}) => ({
    ...running(id, "lore/revisionHistory"),
    messageKey: "revisions.toast.loading",
    ...extra,
  });

  // A revisions load is a local + remote pair; both feed one row's count.
  it("sums counts from every request on a collapsed row", () => {
    let state = add(initialState, loading("req-local"), loading("req-remote"));
    state = reducer(
      state,
      addBackgroundProcessCount({
        id: "req-local",
        delta: 25,
        countKind: "revisions",
      })
    );
    state = reducer(
      state,
      addBackgroundProcessCount({
        id: "req-remote",
        delta: 10,
        countKind: "revisions",
      })
    );

    expect(state.processes).toHaveLength(1);
    expect(state.processes[0].progress).toEqual({
      phase: "writing",
      processed: 35,
      countKind: "revisions",
    });
  });

  it("keeps collapsing counting rows once they carry progress", () => {
    let state = add(initialState, loading("req-1"));
    state = reducer(
      state,
      addBackgroundProcessCount({
        id: "req-1",
        delta: 5,
        countKind: "revisions",
      })
    );
    state = add(state, loading("req-2"));

    expect(state.processes.map((process) => process.requestIds)).toEqual([
      ["req-1", "req-2"],
    ]);
  });

  // An inner stage counts into its commit's row, then the commit's own
  // progress takes over; a different kind of count must not add to it.
  it("starts over for a different kind of count", () => {
    const committing = {
      ...running("req-commit", "lore/revisionCommit"),
      reportsProgress: true,
    };
    let state = add(initialState, committing);
    state = reducer(
      state,
      addBackgroundProcessCount({
        id: "req-commit",
        delta: 4,
        countKind: "staged",
      })
    );
    state = reducer(
      state,
      addBackgroundProcessCount({
        id: "req-commit",
        delta: 1,
        countKind: "unstaged",
      })
    );

    expect(state.processes[0].progress).toEqual({
      phase: "writing",
      processed: 1,
      countKind: "unstaged",
    });
  });

  it("ignores a count for a request no row stands for", () => {
    const state = add(initialState, loading("req-1"));

    expect(
      reducer(
        state,
        addBackgroundProcessCount({
          id: "req-unknown",
          delta: 1,
          countKind: "revisions",
        })
      )
    ).toEqual(state);
  });

  it("never collapses rows that will report their own progress", () => {
    const pushing = (id: string) => ({
      ...running(id, "lore/branchPush"),
      reportsProgress: true,
    });

    const state = add(initialState, pushing("req-1"), pushing("req-2"));

    expect(state.processes).toHaveLength(2);
  });
});

describe("backgroundProcessesSlice — deferred rows", () => {
  const loading = (id: string, isDeferred?: boolean) => ({
    ...running(id, "lore/revisionHistory"),
    ...(isDeferred ? { isDeferred } : {}),
  });

  it("reveals a deferred row by any of its requestIds", () => {
    const state = add(initialState, loading("req-1", true));

    expect(state.processes[0].isDeferred).toBe(true);
    expect(
      reducer(state, revealBackgroundProcess({ id: "req-1" })).processes[0]
        .isDeferred
    ).toBeUndefined();
  });

  // The remote read of a revisions pair is shown right away today; joining
  // the deferred local read's row must not hide it.
  it("reveals a deferred row when an immediate request joins it", () => {
    const state = add(
      initialState,
      loading("req-local", true),
      loading("req-remote")
    );

    expect(state.processes).toHaveLength(1);
    expect(state.processes[0].isDeferred).toBeUndefined();
  });

  it("keeps a visible row visible when a deferred request joins it", () => {
    const state = add(
      initialState,
      loading("req-remote"),
      loading("req-local", true)
    );

    expect(state.processes[0].isDeferred).toBeUndefined();
  });

  it("ignores a reveal for a row that has already gone", () => {
    expect(
      reducer(initialState, revealBackgroundProcess({ id: "req-gone" }))
    ).toEqual(initialState);
  });
});

describe("backgroundProcessesSlice — lingering rows", () => {
  const loading = (id: string) => running(id, "lore/revisionHistory");

  it("keeps a row whose last request settled when asked to linger", () => {
    let state = add(initialState, loading("req-1"));
    state = reducer(
      state,
      removeBackgroundProcess({ id: "req-1", linger: true })
    );

    expect(state.processes).toHaveLength(1);
    expect(state.processes[0].isLingering).toBe(true);
    expect(state.processes[0].requestIds).toEqual([]);
  });

  it("does not linger while other requests still hold the row", () => {
    let state = add(initialState, loading("req-1"), loading("req-2"));
    state = reducer(
      state,
      removeBackgroundProcess({ id: "req-1", linger: true })
    );

    expect(state.processes[0].isLingering).toBeUndefined();
  });

  it("hands a lingering row to the next request with a fresh count", () => {
    let state = add(initialState, loading("req-1"));
    state = reducer(
      state,
      setBackgroundProcessRequestCount({
        id: "req-1",
        count: 25,
        countKind: "revisions",
      })
    );
    state = reducer(
      state,
      removeBackgroundProcess({ id: "req-1", linger: true })
    );
    state = add(state, loading("req-2"));

    expect(state.processes).toHaveLength(1);
    expect(state.processes[0].id).toBe("req-1");
    expect(state.processes[0].requestIds).toEqual(["req-2"]);
    expect(state.processes[0].isLingering).toBeUndefined();
    expect(state.processes[0].progress).toBeUndefined();
    expect(state.processes[0].requestCounts).toBeUndefined();
  });

  it("drops a lingering row, but not one a new request picked up", () => {
    let state = add(initialState, loading("req-1"));
    state = reducer(
      state,
      removeBackgroundProcess({ id: "req-1", linger: true })
    );
    const pickedUp = add(state, loading("req-2"));

    expect(
      reducer(state, dropLingeringBackgroundProcess({ rowId: "req-1" }))
        .processes
    ).toEqual([]);
    expect(
      reducer(pickedUp, dropLingeringBackgroundProcess({ rowId: "req-1" }))
        .processes
    ).toHaveLength(1);
  });

  it("f26887-2: a joined row keeps its oldest start; a lingering row restarts with the next page", () => {
    let state = add(
      initialState,
      { ...loading("req-1"), startedAt: 1000 },
      { ...loading("req-2"), startedAt: 2000 }
    );
    expect(state.processes[0].startedAt).toBe(1000);

    state = reducer(state, removeBackgroundProcess({ id: "req-1" }));
    state = reducer(
      state,
      removeBackgroundProcess({ id: "req-2", linger: true })
    );
    state = add(state, { ...loading("req-3"), startedAt: 9000 });

    expect(state.processes).toHaveLength(1);
    expect(state.processes[0].startedAt).toBe(9000);
  });

  it("removes without lingering by default", () => {
    const state = reducer(
      add(initialState, loading("req-1")),
      removeBackgroundProcess({ id: "req-1" })
    );

    expect(state.processes).toEqual([]);
  });
});
