// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreLoadRepository } from "../../actions/loreLoadRepository";
import { addAlertBanner } from "../../slices/alertBannersSlice";
import { getRepositoryEntryKey } from "../../slices/repositoriesSlice";
import { repositoryImportAlertMiddleware } from "../repositoryImportAlertMiddleware";

import type { SliceRepository } from "../../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("@renderer/utils/i18n", () => ({
  default: {
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key} ${JSON.stringify(opts)}` : key,
  },
}));

function makeRepo(overrides: Partial<SliceRepository> = {}): SliceRepository {
  return {
    id: "repo-1",
    repositoryName: "testRepository",
    repositoryPath: "/repos/testRepository",
    ...overrides,
  } as unknown as SliceRepository;
}

const ORIGINAL = makeRepo({ repositoryPath: "/repos/testRepository" });
const COPY = makeRepo({ repositoryPath: "/repos/testRepository - Copy" });

// The middleware reads the list on both sides of next(), so the store cannot be
// a fixed snapshot: `next` stands in for the reducer and writes the loaded entry
// under its key, which is how a first-time import differs from a re-import.
function makeStore(trackedBeforeLoad: SliceRepository[]) {
  const list: Record<string, SliceRepository> = {};
  for (const repo of trackedBeforeLoad)
    list[getRepositoryEntryKey(repo)] = repo;

  const dispatch = vi.fn();
  const storeApi = {
    getState: vi.fn(() => ({ repositories: { list } }) as unknown as RootState),
    dispatch,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;

  const next = vi.fn((action: unknown) => {
    if (loreLoadRepository.fulfilled.match(action)) {
      const loaded = (action as ReturnType<typeof loreLoadRepository.fulfilled>)
        .payload;
      list[getRepositoryEntryKey(loaded)] = loaded;
    }
  });

  return { storeApi, dispatch, next };
}

function loadFulfilled(
  repo: SliceRepository,
  arg: { isImport?: boolean } = { isImport: true }
) {
  return loreLoadRepository.fulfilled(repo, "req-1", {
    path: repo.repositoryPath,
    activate: false,
    ...arg,
  });
}

describe("repositoryImportAlertMiddleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("names the existing path when the import adds a second copy", () => {
    const { storeApi, dispatch, next } = makeStore([ORIGINAL]);

    repositoryImportAlertMiddleware(storeApi)(next)(loadFulfilled(COPY));

    expect(dispatch).toHaveBeenCalledWith(
      addAlertBanner({
        id: `import-existing-clone-${getRepositoryEntryKey(COPY)}`,
        status: "informational",
        message: `repositories.importExistingClone.message ${JSON.stringify({
          repoName: "testRepository",
          existingPath: ORIGINAL.repositoryPath,
        })}`,
        autoDismissMs: 5000,
      })
    );
  });

  // Re-importing a tracked folder only refreshes its entry, so the "has been
  // added as a separate local copy" banner would be a false claim — but the
  // import still needs an outcome, hence the already-tracked banner instead.
  it("reports an already-tracked path when another clone exists", () => {
    const { storeApi, dispatch, next } = makeStore([ORIGINAL, COPY]);

    repositoryImportAlertMiddleware(storeApi)(next)(loadFulfilled(COPY));

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(
      addAlertBanner({
        id: `import-already-tracked-${getRepositoryEntryKey(COPY)}`,
        status: "informational",
        message: `repositories.importAlreadyTracked.message ${JSON.stringify({
          repoName: "testRepository",
          path: COPY.repositoryPath,
        })}`,
        autoDismissMs: 5000,
      })
    );
  });

  it("reports an already-tracked path with no other clone", () => {
    const { storeApi, dispatch, next } = makeStore([ORIGINAL]);

    repositoryImportAlertMiddleware(storeApi)(next)(loadFulfilled(ORIGINAL));

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(
      addAlertBanner({
        id: `import-already-tracked-${getRepositoryEntryKey(ORIGINAL)}`,
        status: "informational",
        message: `repositories.importAlreadyTracked.message ${JSON.stringify({
          repoName: "testRepository",
          path: ORIGINAL.repositoryPath,
        })}`,
        autoDismissMs: 5000,
      })
    );
  });

  it("stays silent when the imported repo is the only entry for its id", () => {
    const { storeApi, dispatch, next } = makeStore([]);

    repositoryImportAlertMiddleware(storeApi)(next)(loadFulfilled(ORIGINAL));

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("stays silent when the other tracked repo is a different one", () => {
    const other = makeRepo({ id: "repo-2", repositoryPath: "/repos/other" });
    const { storeApi, dispatch, next } = makeStore([other]);

    repositoryImportAlertMiddleware(storeApi)(next)(loadFulfilled(COPY));

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("stays silent for a non-import load that adds a second copy", () => {
    const { storeApi, dispatch, next } = makeStore([ORIGINAL]);

    repositoryImportAlertMiddleware(storeApi)(next)(loadFulfilled(COPY, {}));

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("ignores unrelated actions", () => {
    const { storeApi, dispatch, next } = makeStore([ORIGINAL, COPY]);

    repositoryImportAlertMiddleware(storeApi)(next)({ type: "some/other" });

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("passes the action through to next", () => {
    const { storeApi, next } = makeStore([ORIGINAL]);
    const action = loadFulfilled(COPY);

    repositoryImportAlertMiddleware(storeApi)(next)(action);

    expect(next).toHaveBeenCalledWith(action);
  });
});
