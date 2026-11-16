// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The ticket's premise is that the cost of a status read is the render fan-out
// it triggers, not the read itself. A repo-wide read rebuilds every status file
// object, so components keyed on a file re-render even when that file did not
// change. A path-scoped read keeps out-of-scope entries by reference, so only
// the files actually read can cause a render.
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import { render } from "@testing-library/react";
import { act } from "react";
import { Provider, useSelector } from "react-redux";
import { describe, expect, it } from "vitest";

import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { RootState } from "@renderer/state/store";

const REPO_PATH = "/repos/scoped";
const TOUCHED = "src/touched.ts";
const UNTOUCHED = "src/untouched.ts";

const makeFile = (
  path: string,
  overrides: Record<string, unknown> = {}
): SliceRepository["statusFiles"][number] =>
  ({
    path,
    size: 100,
    action: 2,
    type: 1,
    flagStaged: 0,
    flagMerged: 0,
    flagConflict: 0,
    flagConflictUnresolved: 0,
    flagConflictAutomerged: 0,
    flagConflictMine: 0,
    flagConflictTheirs: 0,
    flagDirty: 1,
    fromPath: "",
    ...overrides,
  }) as unknown as SliceRepository["statusFiles"][number];

const makePayload = (
  statusFiles: SliceRepository["statusFiles"]
): SliceRepository =>
  ({
    id: "repo-scoped",
    repositoryPath: REPO_PATH,
    repositoryName: "scoped",
    statusRevision: {
      repository: "repo-scoped",
      branch: "b1",
      branchName: "main",
      revision: "rev-1",
      revisionNumber: 3,
      revisionLocal: "rev-1",
      revisionLocalNumber: 3,
    },
    statusFiles,
    ignoredPaths: [],
    outOfViewPaths: [],
    orgName: null,
    serverUrl: null,
  }) as unknown as SliceRepository;

const fullRead = (statusFiles: SliceRepository["statusFiles"]) =>
  loreLoadRepository.fulfilled(makePayload(statusFiles), "req", {
    path: REPO_PATH,
    statusArgs: { staged: true, checkDirty: true },
  });

const scopedRead = (
  statusFiles: SliceRepository["statusFiles"],
  paths: string[]
) =>
  loreLoadRepository.fulfilled(makePayload(statusFiles), "req", {
    path: REPO_PATH,
    statusArgs: { staged: true, checkDirty: true, paths },
  });

const bothFiles = () => [makeFile(TOUCHED), makeFile(UNTOUCHED)];

// Staging TOUCHED: it comes back staged, UNTOUCHED is not re-reported.
const touchedNowStaged = () => [makeFile(TOUCHED, { flagStaged: 1 })];

const setup = () => {
  const store = configureStore({
    reducer: { repositories: repositoriesReducer },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

  const counts = { untouched: 0 };

  // Reference-equality subscription to one file's status entry: it re-renders
  // exactly when that entry's identity changes.
  const UntouchedRow = () => {
    useSelector((s: RootState) =>
      lastLoadedRepositorySelector(s)?.statusFiles.find(
        (f) => f.path === UNTOUCHED
      )
    );
    counts.untouched += 1;
    return null;
  };

  act(() => {
    store.dispatch(fullRead(bothFiles()));
  });
  render(
    <Provider store={store}>
      <UntouchedRow />
    </Provider>
  );

  return { store, counts };
};

const untouchedEntry = (store: ReturnType<typeof setup>["store"]) =>
  lastLoadedRepositorySelector(
    store.getState() as unknown as RootState
  )?.statusFiles.find((f) => f.path === UNTOUCHED);

describe("render fan-out of a scoped versus a repo-wide read", () => {
  it("re-renders an unrelated file's row on a repo-wide read that changed another file", () => {
    const { store, counts } = setup();
    const before = counts.untouched;
    const entryBefore = untouchedEntry(store);

    // A repo-wide read re-reports every file, so UNTOUCHED arrives as a new
    // object even though nothing about it changed.
    act(() => {
      store.dispatch(
        fullRead([makeFile(TOUCHED, { flagStaged: 1 }), makeFile(UNTOUCHED)])
      );
    });

    expect(untouchedEntry(store)).not.toBe(entryBefore);
    expect(counts.untouched).toBeGreaterThan(before);
  });

  it("leaves an unrelated file's row untouched on a scoped read", () => {
    const { store, counts } = setup();
    const before = counts.untouched;
    const entryBefore = untouchedEntry(store);

    act(() => {
      store.dispatch(scopedRead(touchedNowStaged(), [TOUCHED]));
    });

    // The scope excluded it, so it keeps its exact previous object — nothing
    // subscribed to it can re-render.
    expect(untouchedEntry(store)).toBe(entryBefore);
    expect(counts.untouched).toBe(before);
  });

  it("still applies the change to the file that was read", () => {
    const { store } = setup();

    act(() => {
      store.dispatch(scopedRead(touchedNowStaged(), [TOUCHED]));
    });

    const files = lastLoadedRepositorySelector(
      store.getState() as unknown as RootState
    )?.statusFiles;
    expect(files?.find((f) => f.path === TOUCHED)?.flagStaged).toBe(1);
    expect(files?.map((f) => f.path).sort()).toEqual(
      [TOUCHED, UNTOUCHED].sort()
    );
  });
});
