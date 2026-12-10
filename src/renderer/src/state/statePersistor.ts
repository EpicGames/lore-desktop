// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  PERSISTED_SLICE_KEYS,
  type PersistedSliceKey,
  type ReduxStateSlices,
  type SaveReduxStateSyncResult,
} from "@shared/reduxStateSlices";
import log from "electron-log/renderer";

import { runMigrations, type MigrationState } from "./migrations";
import { persistedSliceSelectors } from "./selectPersistableState";
import { store } from "./store";
import { hiResNow } from "../utils/hiResNow";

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

// Each slice's saved form as last written. Empty until the first save, which
// therefore writes every slice: migrations ran on the loaded whole, and can
// have touched any of them.
let lastSaved: ReduxStateSlices = {};
let saveQueue: Promise<void> = Promise.resolve();

// The unload save can run while an async save is still awaiting main, so
// saves can finish out of order. Each records, per slice, the save that last
// started writing it; only that save may move the slice's baseline, or an
// older value would pass for saved over the newer one on disk.
let lastSaveId = 0;
const latestSaveOf: Partial<Record<PersistedSliceKey, number>> = {};

const startSave = (changed: ReduxStateSlices): number => {
  const saveId = ++lastSaveId;
  for (const key of Object.keys(changed) as PersistedSliceKey[]) {
    latestSaveOf[key] = saveId;
  }
  return saveId;
};

const recordSaved = (changed: ReduxStateSlices, saveId: number) => {
  const next = { ...lastSaved };
  for (const key of Object.keys(changed) as PersistedSliceKey[]) {
    if (latestSaveOf[key] === saveId) next[key] = changed[key];
  }
  lastSaved = next;
};

// Null when every slice matches what was last saved.
const changedSlices = (): ReduxStateSlices | null => {
  const state = store.getState();
  const changed: ReduxStateSlices = {};
  let changedCount = 0;
  for (const key of PERSISTED_SLICE_KEYS) {
    const saved = persistedSliceSelectors[key](state);
    if (Object.hasOwn(lastSaved, key) && lastSaved[key] === saved) continue;
    changed[key] = saved;
    changedCount++;
  }
  return changedCount === 0 ? null : changed;
};

const saveChangedSlices = async () => {
  const changed = changedSlices();
  if (!changed) return;

  const start = performance.now();
  const saveId = startSave(changed);
  const t0 = hiResNow();
  const pending = window.api.saveReduxState(changed);
  const sendMs = hiResNow() - t0;
  try {
    window.api.recordObservability?.({ kind: "stateSaveSend", sendMs });
  } catch {
    // Observability is best-effort.
  }
  await pending;
  // Only after main has written them: a failed save is retried next tick.
  recordSaved(changed, saveId);
  const tickMs = Math.round(performance.now() - start);
  log.debug(
    `[persist] redux_state slices=${Object.keys(changed).join(",")} tickMs=${tickMs}`
  );
};

// Saves run one at a time, so a slower earlier save can't land after a later
// one and leave the older value on disk.
export const statePersist = (): Promise<void> => {
  const save = saveQueue.then(saveChangedSlices);
  saveQueue = save.catch(() => undefined);
  return save;
};

// A change inside the debounce window would otherwise be lost when the window
// closes or the app quits. An async save still in flight has not updated
// lastSaved yet, so its slices go again; main handles one renderer's messages
// in order and writes the async save synchronously, so the repeat lands after
// it and is harmless.
const saveChangedSlicesSync = () => {
  const changed = changedSlices();
  if (!changed) return;
  const saveId = startSave(changed);
  let result: SaveReduxStateSyncResult;
  try {
    result = window.api.saveReduxStateSync(changed);
  } catch (error) {
    // A slice that structured clone rejects throws here, before main sees it.
    result = { ok: false, error: String(error) };
  }
  if (result.ok) {
    recordSaved(changed, saveId);
  } else {
    log.error("[persist] Could not save state on unload.", result.error);
  }
};

export const subscribeStatePersist = () => {
  // A plain timer rather than radash debounce: its cancel() turns debouncing
  // off for good, and an unload a handler vetoes leaves the page running.
  let pendingSave: ReturnType<typeof setTimeout> | undefined;
  const unsubscribeStore = store.subscribe(() => {
    clearTimeout(pendingSave);
    pendingSave = setTimeout(() => {
      pendingSave = undefined;
      log.debug("Persisting Redux state...");
      // A failed save leaves its slices unsaved, so the next tick retries them.
      void statePersist().catch((error) =>
        log.error("[persist] Could not save state.", error)
      );
    }, STORE_DUMP_INTERVAL);
  });
  const onBeforeUnload = () => {
    clearTimeout(pendingSave);
    pendingSave = undefined;
    saveChangedSlicesSync();
  };
  window.addEventListener("beforeunload", onBeforeUnload);
  return () => {
    clearTimeout(pendingSave);
    unsubscribeStore();
    window.removeEventListener("beforeunload", onBeforeUnload);
  };
};
