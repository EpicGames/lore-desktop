// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { getDatabase } from "../database/database";

import type {
  PluginManifest,
  PluginSource,
} from "@lore-vcs/desktop-plugins-sdk";

export interface PluginRegistryRecord {
  id: string;
  source: PluginSource;
  path: string;
  version: string;
  enginesLore: string;
  trust: string | null;
  enabled: boolean;
  userDisabled: boolean;
  installedAt: number;
  updatedAt: number;
  manifest: PluginManifest;
  error: string | null;
}

type Row = {
  id: string;
  source: string;
  path: string;
  version: string;
  engines_urc: string;
  trust: string | null;
  enabled: number;
  user_disabled: number;
  installed_at: number;
  updated_at: number;
  manifest_json: string;
  error: string | null;
};

export function upsertPlugin(input: {
  id: string;
  source: PluginSource;
  path: string;
  manifest: PluginManifest;
  trust?: string | null;
  enabled?: boolean;
  error?: string | null;
}): void {
  const db = getDatabase();
  const now = Date.now();
  // The UPDATE branch leaves user_disabled alone so the user's disable choice
  // survives rediscovery at boot.
  const stmt = db.prepare(`
    INSERT INTO plugin_registry (
      id, source, path, version, engines_urc, trust, enabled,
      installed_at, updated_at, manifest_json, error
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, json(?), ?)
    ON CONFLICT(id) DO UPDATE SET
      source = excluded.source,
      path = excluded.path,
      version = excluded.version,
      engines_urc = excluded.engines_urc,
      trust = excluded.trust,
      enabled = excluded.enabled,
      updated_at = excluded.updated_at,
      manifest_json = excluded.manifest_json,
      error = excluded.error
  `);
  stmt.run(
    input.id,
    input.source,
    input.path,
    input.manifest.version,
    input.manifest.enginesLore,
    input.trust ?? null,
    input.enabled === false ? 0 : 1,
    now,
    now,
    JSON.stringify(input.manifest),
    input.error ?? null
  );
}

export function markMissing(idsPresent: string[]): void {
  const db = getDatabase();
  if (idsPresent.length === 0) {
    db.prepare("UPDATE plugin_registry SET enabled = 0").run();
    return;
  }
  const placeholders = idsPresent.map(() => "?").join(", ");
  db.prepare(
    `UPDATE plugin_registry SET enabled = 0 WHERE id NOT IN (${placeholders})`
  ).run(...idsPresent);
}

export function markErrored(id: string, error: string | null): void {
  const db = getDatabase();
  db.prepare(
    `UPDATE plugin_registry SET error = ?, updated_at = ? WHERE id = ?`
  ).run(error, Date.now(), id);
}

export function getAll(): PluginRegistryRecord[] {
  const db = getDatabase();
  const rows = db
    .prepare("SELECT * FROM plugin_registry ORDER BY id ASC")
    .all() as Row[];
  return rows.map(rowToRecord);
}

function rowToRecord(row: Row): PluginRegistryRecord {
  const manifest = JSON.parse(row.manifest_json) as PluginManifest;
  return {
    id: row.id,
    source: row.source as PluginSource,
    path: row.path,
    version: row.version,
    // The engines_urc column keeps its legacy name deliberately: the registry
    // is rebuilt from disk every boot, so it is a derived cache rather than
    // state worth migrating.
    enginesLore: row.engines_urc,
    trust: row.trust,
    enabled: row.enabled === 1,
    userDisabled: row.user_disabled === 1,
    installedAt: row.installed_at,
    updatedAt: row.updated_at,
    manifest,
    error: row.error,
  };
}

export function setUserDisabled(id: string, userDisabled: boolean): void {
  const db = getDatabase();
  db.prepare(
    `UPDATE plugin_registry SET user_disabled = ?, updated_at = ? WHERE id = ?`
  ).run(userDisabled ? 1 : 0, Date.now(), id);
}

export function deletePlugin(id: string): void {
  const db = getDatabase();
  db.prepare(`DELETE FROM plugin_registry WHERE id = ?`).run(id);
}

export function getById(id: string): PluginRegistryRecord | null {
  const db = getDatabase();
  const row = db
    .prepare("SELECT * FROM plugin_registry WHERE id = ?")
    .get(id) as Row | undefined;
  return row ? rowToRecord(row) : null;
}
