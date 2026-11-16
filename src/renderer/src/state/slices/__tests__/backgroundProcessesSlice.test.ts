// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Rows are keyed per requestId, so two components dispatching the same thunk in
// one tick (the Branches tab and the header's branch switcher both fetch the
// branch list on mount) used to render two identical toast rows for the length
// of the fetch. They collapse into one row that survives until the last of the
// collapsed requests settles.

import reducer, {
  addBackgroundProcess,
  clearAllProcesses,
  initialState,
  ProcessStatus,
  removeBackgroundProcess,
  setBackgroundProcessProgress,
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
