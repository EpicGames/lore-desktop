// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import log from "electron-log/renderer";
import { debounce } from "radash";

import { runMigrations, type MigrationState } from "./migrations";
import { selectPersistableState } from "./selectPersistableState";
import { store } from "./store";

import type { RootState } from "./store";

// Persist state at most every 1 second
const STORE_DUMP_INTERVAL = 1000;

export const stateLoader = async (): Promise<Partial<RootState>> => {
  const state = await window.api.loadReduxState<MigrationState>();
  if (!state) return {};
  const fromVersion = state.global?.migrationVersion ?? 0;
  const { state: migrated, toVersion } = runMigrations(state, fromVersion);
  // Stamp the new version onto the loaded state so it round-trips through
  // `hydrateState` and gets persisted on the next save tick. `hydrateState`
  // deep-merges with the reducer-provided defaults, so a partial `global` is
  // safe here.
  migrated.global = {
    ...migrated.global,
    migrationVersion: toVersion,
  } as RootState["global"];
  return migrated as Partial<RootState>;
};

export const statePersist = async () => {
  const start = performance.now();
  const stateToPersist = selectPersistableState(store.getState());
  await window.api.saveReduxState(stateToPersist);
  const tickMs = Math.round(performance.now() - start);
  log.debug(`[persist] redux_state tickMs=${tickMs}`);
};

export const subscribeStatePersist = () =>
  store.subscribe(
    debounce({ delay: STORE_DUMP_INTERVAL }, () => {
      log.debug("Persisting Redux state...");
      void statePersist();
    })
  );
