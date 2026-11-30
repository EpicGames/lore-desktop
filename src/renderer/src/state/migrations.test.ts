// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";

import {
  LATEST_MIGRATION_VERSION,
  runMigrations,
  type MigrationState,
} from "./migrations";

import type { RemoteRepositoryEntry } from "./actions/loreRepositoryList";
import type { SliceRepository } from "./slices/repositoriesSlice";

const repo = (overrides: Partial<SliceRepository>): SliceRepository =>
  ({
    id: "repo-1",
    repositoryPath: "/path/to/repo-1",
    repositoryName: "repo-1",
    statusRevision: { branch: "main" },
    statusFiles: [],
    orgName: null,
    serverUrl: null,
    ...overrides,
  }) as SliceRepository;

const PATH_A = "/path/a";
const HASH_A = hashRepositoryPath(PATH_A);

describe("runMigrations", () => {
  it("returns the latest version when run from version 0", () => {
    const { toVersion } = runMigrations({}, 0);
    expect(toVersion).toBe(LATEST_MIGRATION_VERSION);
  });

  it("returns the latest version when state is already up-to-date", () => {
    const state: MigrationState = {
      repositories: { list: {}, lastLoadedRepositoryHash: "" },
    };
    const { toVersion } = runMigrations(state, LATEST_MIGRATION_VERSION);
    expect(toVersion).toBe(LATEST_MIGRATION_VERSION);
  });

  it("converts legacy `favorites: string[]` into inline isFavorite flags", () => {
    const r = repo({ id: "id-a", repositoryPath: PATH_A });
    const state: MigrationState = {
      repositories: {
        list: { "id-a": r },
        favorites: ["id-a"],
      },
    };
    const { state: migrated } = runMigrations(state, 0);
    expect(migrated.repositories?.list?.[HASH_A]?.isFavorite).toBe(true);
    expect(migrated.repositories?.favorites).toBeUndefined();
  });

  it("re-keys repositories.list by hashed repositoryPath", () => {
    const r = repo({ id: "id-a", repositoryPath: PATH_A });
    const state: MigrationState = {
      repositories: { list: { "id-a": r } },
    };
    const { state: migrated } = runMigrations(state, 0);
    expect(migrated.repositories?.list?.[HASH_A]).toBe(r);
    expect(migrated.repositories?.list?.["id-a"]).toBeUndefined();
    expect(migrated.repositories?.list?.[PATH_A]).toBeUndefined();
  });

  it("renames lastLoadedRepositoryId → lastLoadedRepositoryHash via the v3+v4 chain", () => {
    const r = repo({ id: "id-a", repositoryPath: PATH_A });
    const state: MigrationState = {
      repositories: {
        list: { "id-a": r },
        lastLoadedRepositoryId: "id-a",
      },
    };
    const { state: migrated } = runMigrations(state, 0);
    expect(migrated.repositories?.lastLoadedRepositoryHash).toBe(HASH_A);
    expect(migrated.repositories?.lastLoadedRepositoryId).toBeUndefined();
    expect(migrated.repositories?.lastLoadedRepositoryPath).toBeUndefined();
  });

  it("v4 alone re-keys path-keyed list to hash-keyed and renames lastLoadedRepositoryPath", () => {
    const r = repo({ id: "id-a", repositoryPath: PATH_A });
    const state: MigrationState = {
      repositories: {
        list: { [PATH_A]: r },
        lastLoadedRepositoryPath: PATH_A,
      },
    };
    // fromVersion=3 means only v4 runs
    const { state: migrated } = runMigrations(state, 3);
    expect(migrated.repositories?.list?.[HASH_A]).toBe(r);
    expect(migrated.repositories?.list?.[PATH_A]).toBeUndefined();
    expect(migrated.repositories?.lastLoadedRepositoryHash).toBe(HASH_A);
    expect(migrated.repositories?.lastLoadedRepositoryPath).toBeUndefined();
  });

  it("v5 collapses entries that differ only by trailing slash", () => {
    const trailingPath = `${PATH_A}/`;
    const rNoSlash = repo({ id: "id-a", repositoryPath: PATH_A });
    const rWithSlash = repo({
      id: "id-a",
      repositoryPath: trailingPath,
      repositoryName: "stale",
    });
    const state: MigrationState = {
      repositories: {
        list: {
          [HASH_A]: rNoSlash,
          [hashRepositoryPath(trailingPath)]: rWithSlash,
        },
      },
    };
    // fromVersion=4 means only v5 runs
    const { state: migrated } = runMigrations(state, 4);
    expect(Object.keys(migrated.repositories?.list ?? {})).toEqual([HASH_A]);
    expect(migrated.repositories?.list?.[HASH_A]?.repositoryPath).toBe(PATH_A);
  });

  it("v5 re-points lastLoadedRepositoryHash through the normalized path", () => {
    const trailingPath = `${PATH_A}/`;
    const trailingHash = hashRepositoryPath(trailingPath);
    const r = repo({ id: "id-a", repositoryPath: trailingPath });
    const state: MigrationState = {
      repositories: {
        list: { [trailingHash]: r },
        lastLoadedRepositoryHash: trailingHash,
      },
    };
    const { state: migrated } = runMigrations(state, 4);
    expect(migrated.repositories?.lastLoadedRepositoryHash).toBe(HASH_A);
    expect(migrated.repositories?.list?.[trailingHash]).toBeUndefined();
    expect(migrated.repositories?.list?.[HASH_A]?.repositoryPath).toBe(PATH_A);
  });

  it("v5 collapses duplicate path separators", () => {
    const messyPath = "/path//a";
    const messyHash = hashRepositoryPath(messyPath);
    const r = repo({ id: "id-a", repositoryPath: messyPath });
    const state: MigrationState = {
      repositories: { list: { [messyHash]: r } },
    };
    const { state: migrated } = runMigrations(state, 4);
    expect(migrated.repositories?.list?.[HASH_A]?.repositoryPath).toBe(PATH_A);
    expect(migrated.repositories?.list?.[messyHash]).toBeUndefined();
  });

  it("v5 is a no-op for entries already in canonical form", () => {
    const r = repo({ id: "id-a", repositoryPath: PATH_A });
    const state: MigrationState = {
      repositories: {
        list: { [HASH_A]: r },
        lastLoadedRepositoryHash: HASH_A,
      },
    };
    const { state: migrated } = runMigrations(state, 4);
    expect(migrated.repositories?.list?.[HASH_A]?.repositoryPath).toBe(PATH_A);
    expect(migrated.repositories?.lastLoadedRepositoryHash).toBe(HASH_A);
  });

  it("v6 nulls persisted orgName on the local list and the remote cache", () => {
    const r = repo({ repositoryPath: PATH_A, orgName: "Epic" });
    const cacheEntry = {
      id: "x",
      orgName: "SomeOrg",
    } as unknown as RemoteRepositoryEntry;
    const state: MigrationState = {
      repositories: { list: { [HASH_A]: r } },
      servers: {
        repositoriesCache: { "lores://host": [cacheEntry] },
      } as unknown as MigrationState["servers"],
    };
    // fromVersion=5 means only v6 runs
    const { state: migrated } = runMigrations(state, 5);
    expect(migrated.repositories?.list?.[HASH_A]?.orgName).toBeNull();
    expect(
      migrated.servers?.repositoriesCache?.["lores://host"]?.[0]?.orgName
    ).toBeNull();
  });

  it("v7 drops an older row's saved revisions and keeps the rest", () => {
    const state = {
      revisions: { list: { "repo-1": { main: { abc: {} } } } },
      repositories: { list: { [HASH_A]: repo({ repositoryPath: PATH_A }) } },
    } as unknown as MigrationState;
    // fromVersion=6 means only v7 runs
    const { state: migrated } = runMigrations(state, 6);
    expect(migrated.revisions).toBeUndefined();
    expect(migrated.repositories?.list?.[HASH_A]?.repositoryPath).toBe(PATH_A);
  });

  it("skips already-applied migrations when fromVersion is set", () => {
    const state: MigrationState = {
      repositories: {
        list: { "id-a": repo({ id: "id-a", repositoryPath: PATH_A }) },
        favorites: ["id-a"],
      },
    };
    const { state: migrated } = runMigrations(state, LATEST_MIGRATION_VERSION);
    expect(migrated.repositories?.favorites).toEqual(["id-a"]);
    expect(migrated.repositories?.list?.["id-a"]?.isFavorite).toBeUndefined();
  });

  it("is a no-op for empty state", () => {
    const { state: migrated } = runMigrations({}, 0);
    expect(migrated).toEqual({});
  });
});
