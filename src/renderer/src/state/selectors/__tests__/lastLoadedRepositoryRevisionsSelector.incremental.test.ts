// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { shardBranchRevisions } from "@renderer/state/slices/revisionShards";
import { describe, expect, it } from "vitest";

import {
  createIncrementalRevisionSort,
  dedupAndSortRevisions,
  lastLoadedRepositoryRevisionsSelector,
} from "../lastLoadedRepositoryRevisionsSelector";

import type { RootState } from "../../store";

type Entry = Parameters<typeof dedupAndSortRevisions>[0] extends
  | Record<string, infer E>
  | undefined
  ? E
  : never;

const ZERO_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

const entry = (n: number, overrides: Record<string, unknown> = {}): Entry =>
  ({
    revision: `r${n}`,
    revisionNumber: n,
    parent: [ZERO_HASH, ZERO_HASH],
    metadata: {
      repositoryId: "repo-1",
      branch: "main",
      timestamp: n,
      title: "",
      message: null,
      "merged-by": "",
      "created-by": "u1",
      "committed-by": "u1",
      "reviewed-by": "",
      "change-request": "",
      "status-checks": "",
      ...overrides,
    },
  }) as unknown as Entry;

const bucket = (...entries: Entry[]) => {
  const map: Record<string, Entry> = {};
  for (const e of entries) map[e.revision] = e;
  return map;
};

const numbers = (list: Entry[]) => list.map((e) => e.revisionNumber);

describe("createIncrementalRevisionSort", () => {
  it("appends an older page without re-sorting what was loaded", () => {
    const sort = createIncrementalRevisionSort();
    const r10 = entry(10);
    const r9 = entry(9);
    const first = sort(bucket(r10, r9));

    const second = sort(bucket(r10, r9, entry(8), entry(7)));

    expect(numbers(second)).toEqual([10, 9, 8, 7]);
    expect(second[0]).toBe(first[0]);
    expect(second[1]).toBe(first[1]);
  });

  it("reads no sort key from a loaded entry when an older page is appended", () => {
    const sort = createIncrementalRevisionSort();
    let sortKeyReads = 0;
    const r10 = Object.defineProperty(entry(10), "revisionNumber", {
      get: () => {
        sortKeyReads++;
        return 10;
      },
    });
    const r9 = entry(9);
    sort(bucket(r10, r9));
    sortKeyReads = 0;

    const second = sort(bucket(r10, r9, entry(8), entry(7)));

    expect(sortKeyReads).toBe(0);
    expect(numbers(second)).toEqual([10, 9, 8, 7]);
  });

  it("keeps the position of a re-streamed anchor", () => {
    const sort = createIncrementalRevisionSort();
    sort(bucket(entry(10), entry(9)));

    const reStreamedAnchor = entry(9);
    const result = sort(bucket(entry(10), reStreamedAnchor, entry(8)));

    expect(numbers(result)).toEqual([10, 9, 8]);
    expect(result[1]).toBe(reStreamedAnchor);
  });

  it("returns the same array when nothing changed", () => {
    const sort = createIncrementalRevisionSort();
    const map = bucket(entry(10), entry(9));
    const first = sort(map);
    expect(sort({ ...map })).toBe(first);
  });

  it("falls back to a full sort for a newer revision or a removal", () => {
    const sort = createIncrementalRevisionSort();
    const r10 = entry(10);
    const r9 = entry(9);
    sort(bucket(r10, r9));

    expect(numbers(sort(bucket(entry(11), r10, r9)))).toEqual([11, 10, 9]);
    expect(numbers(sort(bucket(r10)))).toEqual([10]);
  });

  it("matches the full sort on a shuffled sequence of pages", () => {
    const sort = createIncrementalRevisionSort();
    const all = Array.from({ length: 40 }, (_, i) => entry(40 - i));
    const loaded: Entry[] = [];
    for (let page = 0; page < 4; page++) {
      loaded.push(...all.slice(page * 10, page * 10 + 10).reverse());
      const map = bucket(...loaded);
      expect(numbers(sort(map))).toEqual(numbers(dedupAndSortRevisions(map)));
    }
  });
});

describe("lastLoadedRepositoryRevisionsSelector row identity", () => {
  const stateFor = (
    branchMap: Record<string, Entry>,
    users: Record<string, { name: string }>
  ) =>
    ({
      repositories: {
        list: {
          "repo-1": { id: "repo-1", statusRevision: { branch: "main" } },
        },
        lastLoadedRepositoryHash: "repo-1",
      },
      revisions: {
        list: { "repo-1": shardBranchRevisions({ main: branchMap }) },
        selectedRevisionsBranchId: "main",
      },
      branches: {
        list: {
          "repo-1": {
            local: { main: { id: "main", name: "main", isCurrent: true } },
          },
        },
        selectedBranchId: "main",
        defaultBranchName: "main",
      },
      users: { list: { "repo-1": users } },
    }) as unknown as RootState;

  it("keeps loaded rows when a page is added or an unrelated user resolves", () => {
    const r10 = entry(10);
    const r9 = entry(9);
    const users = { u1: { name: "Ada" } };
    const first = lastLoadedRepositoryRevisionsSelector(
      stateFor(bucket(r10, r9), users)
    );

    const second = lastLoadedRepositoryRevisionsSelector(
      stateFor(bucket(r10, r9, entry(8)), { ...users, u2: { name: "Bo" } })
    );

    expect(second[0]).toBe(first[0]);
    expect(second[1]).toBe(first[1]);
    expect(second[2].metadata["committed-by-username"]).toBe("Ada");
  });

  it("rebuilds a row whose author name changes", () => {
    const r10 = entry(10);
    const first = lastLoadedRepositoryRevisionsSelector(
      stateFor(bucket(r10), { u1: { name: "Ada" } })
    );
    const second = lastLoadedRepositoryRevisionsSelector(
      stateFor(bucket(r10), { u1: { name: "Ada L." } })
    );

    expect(second[0]).not.toBe(first[0]);
    expect(second[0].metadata["committed-by-username"]).toBe("Ada L.");
  });
});
