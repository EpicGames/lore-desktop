// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { randomBytes } from "crypto";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from "fs";
import os from "os";
import path from "path";

import { PLUGIN_NAME_PATTERN } from "@lore-vcs/desktop-plugins-sdk/manifest";
import { app } from "electron";
import log from "electron-log";

import {
  isPathInside,
  isPhysicallyInside,
  isReconciledPathEqual,
  realpathWithVfsFallback,
} from "../../utils/resolveInsideDirectory";
import {
  describeValidationFailure,
  getHostVersion,
  validateEngine,
} from "../engineValidator";
import { describeManifestError, parseManifest } from "../manifestParser";
import { userRoot } from "../pluginDiscovery";
import { getById } from "../pluginRegistryRepo";
import {
  DEFAULT_EXTRACT_LIMITS,
  extractZip,
  type ExtractLimits,
} from "./extractZip";
import { pickedPaths, type PickedPaths } from "./pickedPaths";

import type { PluginSource } from "@lore-vcs/desktop-plugins-sdk";
import type {
  PluginMgmtInstallArgs,
  PluginMgmtInstallOrigin,
  PluginMgmtInstallPhase,
  PluginMgmtInstallProgressPayload,
  PluginMgmtInstallResult,
} from "@shared/plugins/pluginManagementIpc";
import type { Stats } from "fs";

// Only the runtime operations an install needs, so the install flow stays
// testable without standing up a MainPluginRuntime.
export interface InstallRuntime {
  retire(pluginId: string): Promise<void>;
  installFromDirectory(dir: string, source: "user" | "dev"): Promise<void>;
  broadcastInstallProgress(payload: PluginMgmtInstallProgressPayload): void;
}

export interface InstallDeps {
  runtime: InstallRuntime;
  pluginsRoot: string;
  hostVersion: string;
  getInstalled: (
    id: string
  ) => { version: string; path: string; source: PluginSource } | null;
  // Picker paths from this session; the only valid "picker" zipPath.
  pickedPaths: PickedPaths;
  forbiddenRoots?: string[];
  limits?: ExtractLimits;
  // Main's own native dialog. Asked for every drop and every replacement,
  // after the zip is extracted and validated, so the answer is about exactly
  // the files that get installed.
  confirmInstall: (request: InstallApprovalRequest) => Promise<boolean>;
  onProgress?: (payload: PluginMgmtInstallProgressPayload) => void;
}

export interface InstallApprovalRequest {
  pluginId: string;
  version: string;
  zipName: string;
  // Set when the install would replace an installed copy.
  existingVersion?: string;
}

type ProgressEmitter = (
  phase: PluginMgmtInstallPhase,
  extra?: { percent?: number; message?: string }
) => void;

const INVALID_ZIP_PATH = "Invalid plugin zip path";
const INVALID_PLUGIN_ID = "Invalid plugin id";
const MANIFEST_NOT_AT_ROOT =
  "The plugin manifest (package.json) must be at the root of the zip, not inside a folder";
const MANIFEST_MISSING =
  'The zip does not contain a plugin manifest (package.json with a "plugin" field) at its root';
const EXISTING_OUTSIDE_ROOT =
  "Refusing to remove the installed plugin: it is not in the plugin's own folder";
const EXISTING_CHANGED_DURING_REMOVAL =
  "Refusing to remove the installed plugin: the plugin folder changed during removal";
const UNREGISTERED_FOLDER_AT_DEST = (id: string, dest: string): string =>
  `A folder for ${id} already exists at ${dest} but is not an installed plugin; remove it and try again`;
const EXISTING_IS_DEV_LINK = (id: string): string =>
  `${id} is linked as a development folder; unlink it from the Plugins screen, then install the zip`;
const EXISTING_IS_BUNDLED = (id: string): string =>
  `${id} is bundled with the app and cannot be replaced by a zip; give the plugin a different id to install it`;
const MAX_INSTALL_ID_LENGTH = 128;
// Null-prototype: `origin` comes from the renderer, so "toString" must miss.
const INSTALL_ORIGINS: Record<string, true> = Object.assign(
  Object.create(null),
  { picker: true, drop: true } satisfies Record<PluginMgmtInstallOrigin, true>
);

export function makeInstallDeps(
  runtime: InstallRuntime,
  confirmInstall: InstallDeps["confirmInstall"]
): InstallDeps {
  return {
    confirmInstall,
    runtime,
    pluginsRoot: userRoot(),
    hostVersion: getHostVersion(),
    getInstalled: (id) => {
      const record = getById(id);
      return record
        ? { version: record.version, path: record.path, source: record.source }
        : null;
    },
    pickedPaths,
    // Installing out of the app bundle or its resources is never legitimate;
    // keeping them out of reach stops a picked path from naming host files.
    forbiddenRoots: [process.resourcesPath, app.getAppPath()].filter(
      (root): root is string => Boolean(root)
    ),
    onProgress: (payload) => runtime.broadcastInstallProgress(payload),
  };
}

// Extracts a user-supplied zip into {plugins root}/@scope/name and hands the
// directory to the runtime. Returns "declined" when main's confirmation is
// refused.
export async function installPluginFromZip(
  args: unknown,
  deps: InstallDeps
): Promise<PluginMgmtInstallResult> {
  const limits = deps.limits ?? DEFAULT_EXTRACT_LIMITS;
  const request = parseInstallArgs(args);
  const emit = makeProgressEmitter(deps.onProgress, request.installId);

  try {
    emit("validating");
    const realZip = await validateZipPath(
      request.zipPath,
      request.origin,
      deps,
      limits
    );

    // A picked path is good for one attempt that reaches the filesystem. A path
    // that failed validation above is not consumed: nothing touched disk.
    try {
      const result = await installValidatedZip(
        realZip,
        request,
        deps,
        limits,
        emit
      );
      emit("done");
      return result;
    } finally {
      if (request.origin === "picker") {
        deps.pickedPaths.consume(request.zipPath);
      }
    }
  } catch (e) {
    emit("failed", { message: (e as Error).message });
    throw e;
  }
}

// Progress is advisory: a sink that throws must never turn a working install
// into a failed one, so every emit is isolated and logged instead.
function makeProgressEmitter(
  sink: InstallDeps["onProgress"],
  installId: string
): ProgressEmitter {
  if (!sink) return () => undefined;
  return (phase, extra) => {
    const payload: PluginMgmtInstallProgressPayload = { installId, phase };
    if (extra?.percent !== undefined) payload.percent = extra.percent;
    if (extra?.message !== undefined) payload.message = extra.message;
    try {
      sink(payload);
    } catch (e) {
      log.warn(
        `[plugins] install progress sink threw during "${phase}": ${(e as Error).message}`
      );
    }
  };
}

// The renderer is untrusted: only the declared shape gets through, and every
// failure is the same vague message so a malformed request learns nothing.
// `installId` is bounded and echoed, never used to build a path or key.
function parseInstallArgs(raw: unknown): PluginMgmtInstallArgs {
  if (!isPlainObject(raw)) throw new Error(INVALID_ZIP_PATH);
  const { zipPath, origin, installId } = raw;
  if (typeof zipPath !== "string") throw new Error(INVALID_ZIP_PATH);
  if (typeof origin !== "string" || !INSTALL_ORIGINS[origin]) {
    throw new Error(INVALID_ZIP_PATH);
  }
  if (
    typeof installId !== "string" ||
    installId.length === 0 ||
    installId.length > MAX_INSTALL_ID_LENGTH ||
    installId.includes("\0")
  ) {
    throw new Error(INVALID_ZIP_PATH);
  }
  return {
    zipPath,
    origin: origin as PluginMgmtInstallOrigin,
    installId,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

async function installValidatedZip(
  realZip: string,
  request: PluginMgmtInstallArgs,
  deps: InstallDeps,
  limits: ExtractLimits,
  emit: ProgressEmitter
): Promise<PluginMgmtInstallResult> {
  const tmp = mkdtempSync(
    path.join(os.tmpdir(), "lore-desktop-plugin-install-")
  );
  try {
    emit("extracting");
    await extractZip(realZip, tmp, limits, (percent) =>
      emit("extracting", { percent })
    );
    emit("checking");
    assertManifestAtRoot(tmp);

    const parsed = parseManifest(tmp, "user");
    if (!parsed.ok) {
      throw new Error(describeManifestError(parsed.error));
    }
    const manifest = parsed.manifest;

    const engine = validateEngine(deps.hostVersion, manifest.enginesLore);
    if (!engine.ok) {
      throw new Error(describeValidationFailure(engine));
    }

    // parseManifest already enforces the grammar; re-asserted because the id is
    // about to become a filesystem path.
    if (!PLUGIN_NAME_PATTERN.test(manifest.id)) {
      throw new Error(INVALID_PLUGIN_ID);
    }
    const [scope, name] = manifest.id.split("/");

    const existing = deps.getInstalled(manifest.id);
    // Dev and bundled folders sit outside the plugins root, so replaceExisting
    // would refuse them anyway; refusing here spares a pointless Replace prompt.
    // Before the mkdir below, so a refusal leaves no plugins root behind.
    if (existing?.source === "dev") {
      throw new Error(EXISTING_IS_DEV_LINK(manifest.id));
    }
    if (existing?.source === "bundled") {
      throw new Error(EXISTING_IS_BUNDLED(manifest.id));
    }

    mkdirSync(deps.pluginsRoot, { recursive: true });
    const rootReal = await realpathWithVfsFallback(deps.pluginsRoot);
    const dest = path.join(rootReal, scope, name);
    if (!isPathInside(rootReal, path.resolve(rootReal, scope, name))) {
      throw new Error(INVALID_PLUGIN_ID);
    }

    // A drop path came from the renderer, not main's picker, and a replacement
    // overwrites a plugin the user already trusts: both need main's own yes.
    if (existing || request.origin === "drop") {
      const approved = await deps
        .confirmInstall({
          pluginId: manifest.id,
          version: manifest.version,
          zipName: path.basename(realZip),
          ...(existing ? { existingVersion: existing.version } : {}),
        })
        .catch((e: unknown) => {
          log.error(
            `[plugins] install confirmation failed: ${(e as Error).message}`
          );
          return false;
        });
      if (!approved) return { status: "declined", pluginId: manifest.id };
    }

    emit("installing");
    if (existing) {
      return await replaceExisting({
        tmp,
        rootReal,
        scopeDir: path.join(rootReal, scope),
        name,
        dest,
        pluginId: manifest.id,
        existingPath: existing.path,
        deps,
        emit,
      });
    }

    // A folder at the target with no registry row (crash leftover, or one
    // discovery skipped for an invalid manifest) breaks the move — raw
    // ENOTEMPTY, or a cross-volume cpSync merge into the stale files. It is
    // refused, not removed: nothing has validated it as ours to delete.
    if (existsNoFollow(dest)) {
      throw new Error(UNREGISTERED_FOLDER_AT_DEST(manifest.id, dest));
    }

    mkdirSync(path.dirname(dest), { recursive: true });
    moveDirectory(tmp, dest);

    try {
      emit("activating");
      await deps.runtime.installFromDirectory(dest, "user");
    } catch (e) {
      // dest is inside rootReal by construction, so this cannot reach past the
      // plugins folder. A plugin that failed to load must not be left behind.
      rmSync(dest, { recursive: true, force: true });
      throw e;
    }

    return { status: "installed", pluginId: manifest.id };
  } finally {
    // The move already consumed tmp on the success path; force ignores that.
    rmSync(tmp, { recursive: true, force: true });
  }
}

type PreviousState = "none" | "parked" | "restored" | "stranded";

// Stage-then-swap so a replacement whose activation fails leaves the user the
// copy that worked: the incoming tree lands in a staging dir beside `dest`,
// the old copy is renamed aside rather than deleted, then the incoming copy is
// renamed into place. Both side paths are id-derived plus a random token
// beside `dest`, so every rename is same-volume and inside the plugins root.
// Discovery skips them for their dot prefix.
async function replaceExisting(input: {
  tmp: string;
  rootReal: string;
  scopeDir: string;
  name: string;
  dest: string;
  pluginId: string;
  existingPath: string;
  deps: InstallDeps;
  emit: ProgressEmitter;
}): Promise<PluginMgmtInstallResult> {
  const {
    tmp,
    rootReal,
    scopeDir,
    name,
    dest,
    pluginId,
    existingPath,
    deps,
    emit,
  } = input;

  // A row resolving anywhere but `dest` is corruption; refusing before
  // retire() leaves the running plugin untouched.
  const existingReal = await realpathOrNull(existingPath);
  if (
    existingReal &&
    !(await isReconciledPathEqual(
      deps.pluginsRoot,
      rootReal,
      dest,
      existingPath,
      existingReal
    ))
  ) {
    throw new Error(EXISTING_OUTSIDE_ROOT);
  }

  const token = randomBytes(6).toString("hex");
  const staging = sideDir(rootReal, scopeDir, `.${name}.staging-${token}`);
  const previous = sideDir(rootReal, scopeDir, `.${name}.previous-${token}`);

  mkdirSync(scopeDir, { recursive: true });
  moveDirectory(tmp, staging);
  // The parked copy is deleted only once provably unneeded: after the incoming
  // copy mounted, or after it was renamed back. A failed restore leaves it as
  // the user's recovery path; startup pruning reports it, never removes it.
  // Held on an object: TS narrows a plain variable wrongly across the nested
  // catch and the finally.
  const parked = { state: "none" as PreviousState };
  try {
    await deps.runtime.retire(pluginId);
    // retire() ran the plugin's own teardown code, so the folder is re-resolved
    // before it is touched. This narrows the window rather than closing it; the
    // residual race grants nothing an in-process plugin could not do directly.
    const currentReal = await realpathOrNull(existingPath);
    if (
      currentReal &&
      !(await isReconciledPathEqual(
        deps.pluginsRoot,
        rootReal,
        dest,
        existingPath,
        currentReal
      ))
    ) {
      throw new Error(EXISTING_CHANGED_DURING_REMOVAL);
    }

    if (existsSync(dest)) {
      renameSync(dest, previous);
      parked.state = "parked";
    }

    try {
      renameSync(staging, dest);
      emit("activating");
      await deps.runtime.installFromDirectory(dest, "user");
    } catch (e) {
      rmSync(dest, { recursive: true, force: true });
      if (parked.state === "parked") {
        try {
          renameSync(previous, dest);
          parked.state = "restored";
        } catch (restoreError) {
          parked.state = "stranded";
          log.error(
            `[plugins] ${pluginId}: incoming copy failed (${(e as Error).message}) and the previous copy could not be restored (${(restoreError as Error).message}); it is kept at ${previous}`
          );
          throw e;
        }
        try {
          await deps.runtime.installFromDirectory(dest, "user");
        } catch (restoreError) {
          log.warn(
            `[plugins] ${pluginId}: restored previous copy but it failed to load: ${(restoreError as Error).message}`
          );
        }
      }
      throw e;
    }
    return { status: "installed", pluginId };
  } finally {
    rmSync(staging, { recursive: true, force: true });
    if (parked.state === "parked" || parked.state === "restored") {
      rmSync(previous, { recursive: true, force: true });
    }
  }
}

// A side directory is only ever a direct child of the id-derived scope dir.
// `name` has no separators and the token is hex, so this cannot fail for a
// validated id; asserted because the result is renamed over and deleted.
function sideDir(rootReal: string, scopeDir: string, entry: string): string {
  const candidate = path.join(scopeDir, entry);
  if (
    !isPathInside(rootReal, candidate) ||
    path.dirname(candidate) !== scopeDir ||
    path.basename(candidate) !== entry
  ) {
    throw new Error(INVALID_PLUGIN_ID);
  }
  return candidate;
}

// For "picker" the allow-list is a provenance check: a path the picker never
// returned is refused before anything touches the filesystem. A renderer that
// claims "drop" to skip it meets main's confirmation instead. Every origin rests
// on the checks below, and the message stays vague so the renderer learns
// nothing about the filesystem.
async function validateZipPath(
  zipPath: string,
  origin: PluginMgmtInstallOrigin,
  deps: InstallDeps,
  limits: ExtractLimits
): Promise<string> {
  if (origin === "picker" && !deps.pickedPaths.has(zipPath)) {
    throw new Error(INVALID_ZIP_PATH);
  }
  if (
    zipPath.length === 0 ||
    zipPath.includes("\0") ||
    !path.isAbsolute(zipPath) ||
    path.extname(zipPath).toLowerCase() !== ".zip"
  ) {
    throw new Error(INVALID_ZIP_PATH);
  }

  // lstat, not stat: a symlink is rejected rather than followed, so the path
  // cannot stand in for a file the picker never showed.
  let stats: Stats;
  try {
    stats = lstatSync(zipPath);
  } catch {
    throw new Error(INVALID_ZIP_PATH);
  }
  if (!stats.isFile()) {
    throw new Error(INVALID_ZIP_PATH);
  }

  let realZip: string;
  try {
    realZip = await realpathWithVfsFallback(zipPath);
  } catch {
    throw new Error(INVALID_ZIP_PATH);
  }

  // Installing from inside the plugins root would have us extract over the
  // source; the other roots hold host files. realZip, not zipPath: see
  // containsPath.
  for (const forbidden of [...(deps.forbiddenRoots ?? []), deps.pluginsRoot]) {
    if (await containsPath(forbidden, realZip)) {
      throw new Error(INVALID_ZIP_PATH);
    }
  }

  // A compressed archive cannot legitimately be larger than the unpack cap.
  if (stats.size > limits.maxTotalBytes) {
    throw new Error(INVALID_ZIP_PATH);
  }

  return realZip;
}

function assertManifestAtRoot(dir: string): void {
  if (hasPluginManifest(dir)) return;

  const topLevelDirs = readdirSync(dir, { withFileTypes: true }).filter(
    (entry) => entry.isDirectory()
  );
  if (
    topLevelDirs.length === 1 &&
    existsSync(path.join(dir, topLevelDirs[0].name, "package.json"))
  ) {
    throw new Error(MANIFEST_NOT_AT_ROOT);
  }
  throw new Error(MANIFEST_MISSING);
}

function hasPluginManifest(dir: string): boolean {
  const pkgPath = path.join(dir, "package.json");
  if (!existsSync(pkgPath)) return false;
  try {
    const parsed = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      plugin?: unknown;
    };
    return (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof parsed.plugin === "object" &&
      parsed.plugin !== null
    );
  } catch {
    return false;
  }
}

// lstat, not existsSync: a symlink counts as occupied and must not be
// followed, and existsSync calls a dangling one absent. Only a "not there"
// errno means absent; anything else propagates rather than failing mid-move.
function existsNoFollow(target: string): boolean {
  try {
    lstatSync(target);
    return true;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return false;
    throw e;
  }
}

function moveDirectory(from: string, to: string): void {
  try {
    renameSync(from, to);
  } catch (e) {
    // The temp dir and the plugins root can sit on different volumes
    // (/tmp vs the user's home), and rename cannot cross that line.
    if ((e as NodeJS.ErrnoException).code !== "EXDEV") throw e;
    cpSync(from, to, { recursive: true });
    rmSync(from, { recursive: true, force: true });
  }
}

// isPhysicallyInside: the zip's path is independently supplied (the
// picker's or the drop's own path), not derived from root, so there is no
// shared spelling for a realpath fallback to recover. realTarget, not the
// raw path: the ancestor walk needs it already resolved (see
// isPhysicallyInside's own comment).
async function containsPath(
  root: string,
  realTarget: string
): Promise<boolean> {
  if (!root) return false;
  return isPhysicallyInside(root, realTarget);
}

async function realpathOrNull(target: string): Promise<string | null> {
  try {
    return await realpathWithVfsFallback(target);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw e;
  }
}
