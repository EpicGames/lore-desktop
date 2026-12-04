// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Main picks the folder itself, so no path travels from the renderer.
// OPEN_DIRECTORY is not reused: it returns the pick to the renderer, so the path
// that comes back to main is indistinguishable from one the renderer invented.

import { lstatSync, statSync } from "fs";
import path from "path";

import { app, BrowserWindow, dialog } from "electron";
import log from "electron-log";

import {
  isPathInside,
  isPhysicallyInside,
  isRealPathInside,
  realpathWithVfsFallback,
} from "../../utils/resolveInsideDirectory";
import {
  describeValidationFailure,
  getHostVersion,
  validateEngine,
} from "../engineValidator";
import { makeInstallDeps } from "../install/installPluginFromZip";
import { enqueue } from "../install/installQueue";
import { describeManifestError, parseManifest } from "../manifestParser";

import type { PluginManagementRuntime } from "../pluginManagementIPC";
import type { PluginManifest } from "@lore-vcs/desktop-plugins-sdk";
import type { PluginMgmtLinkDevResult } from "@shared/plugins/pluginManagementIpc";

const INVALID_FOLDER = "Invalid plugin folder";
const FOLDER_NOT_FOUND = "Plugin folder not found";
const FORBIDDEN_ROOT =
  "Refusing to link a folder inside the app or the installed-plugins root";
const DIALOG_ALREADY_OPEN = "A plugin folder dialog is already open";
// Also thrown by the runtime's pre-mount re-check, so both sides of the queue
// report a swapped folder the same way.
export const FOLDER_CHANGED = "Plugin folder changed";

// Covers the picker and the validation that follows it, so a second
// PLUGIN_MGMT_LINK_DEV cannot stack another dialog on the same window.
let dialogOpen = false;

// Named so the default-or-stub local can be annotated: an un-annotated union
// of the two is not callable, and it picks dialog.showOpenDialog's overload.
type ShowOpenDialog = (
  window: Electron.BrowserWindow | null,
  options: Electron.OpenDialogOptions
) => Promise<Electron.OpenDialogReturnValue>;

export interface LinkDevFolderDeps {
  // Injectable so tests never open a native dialog.
  showOpenDialog?: ShowOpenDialog;
  homeDir?: string;
  // Parents the picker so macOS cannot hide the dialog behind the app.
  sender?: Electron.WebContents;
}

// makeInstallDeps needs the installer's slice; mount needs linkDevDirectory.
type LinkDevRuntime = Pick<
  PluginManagementRuntime,
  | "linkDevDirectory"
  | "retire"
  | "installFromDirectory"
  | "broadcastInstallProgress"
>;

export async function linkDevFolder(
  runtime: LinkDevRuntime,
  deps: LinkDevFolderDeps = {}
): Promise<PluginMgmtLinkDevResult> {
  if (dialogOpen) throw new Error(DIALOG_ALREADY_OPEN);

  const showOpenDialog: ShowOpenDialog =
    deps.showOpenDialog ??
    ((window, options) =>
      window
        ? dialog.showOpenDialog(window, options)
        : dialog.showOpenDialog(options));

  dialogOpen = true;
  let realDir: string;
  try {
    // No sender (tests, direct callers) means an unparented dialog; a sender
    // whose window is gone is a cancel.
    const window = deps.sender
      ? BrowserWindow.fromWebContents(deps.sender)
      : null;
    if (deps.sender && !window) {
      log.error("Could not find the BrowserWindow instance for the sender.");
      return { status: "canceled" };
    }

    const result = await showOpenDialog(window, {
      properties: ["openDirectory"],
      defaultPath: deps.homeDir ?? app.getPath("home"),
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { status: "canceled" };
    }

    const picked = result.filePaths[0];
    if (
      typeof picked !== "string" ||
      !path.isAbsolute(picked) ||
      picked.includes("\0")
    ) {
      throw new Error(INVALID_FOLDER);
    }

    // lstat before realpath so a dangling symlink reads as missing rather than
    // a raw errno.
    try {
      lstatSync(picked);
      realDir = await realpathWithVfsFallback(picked);
    } catch {
      throw new Error(FOLDER_NOT_FOUND);
    }

    await assertLinkableDir(realDir, runtime, picked);

    const parse = parseManifest(realDir, "dev");
    if (!parse.ok) throw new Error(describeManifestError(parse.error));

    assertBuiltOutput(realDir, parse.manifest);

    const engine = validateEngine(getHostVersion(), parse.manifest.enginesLore);
    if (!engine.ok) throw new Error(describeValidationFailure(engine));
  } finally {
    dialogOpen = false;
  }

  // Outside the flag: the queue can hold this behind other lifecycle work, and
  // that wait must not block the next pick.
  return enqueue(() => runtime.linkDevDirectory(realDir));
}

// Linking is the dev equivalent of installing, so the entry files the manifest
// names must already be built; otherwise the folder fails later, mid-mount.
export function assertBuiltOutput(dir: string, manifest: PluginManifest): void {
  const root = path.resolve(dir);
  for (const rel of [manifest.main, manifest.renderer]) {
    if (!rel) continue;
    const file = path.resolve(root, rel);
    // Defense in depth: parseManifest already refuses absolute and ".."
    // entries, but path.resolve does not enforce containment.
    if (!isPathInside(root, file)) throw new Error(INVALID_FOLDER);
    if (!isRegularFile(file)) {
      throw new Error(`Build the plugin first (missing ${rel})`);
    }
    // The lstat above only refuses a symlink in the leaf; an intermediate one
    // ("dist" -> outside the folder) is transparent to it, so the build output
    // the host would load is whatever the link points at. Ordered after the
    // lstat so a folder that was never built still reports that, not an escape.
    if (!isRealPathInside(root, file)) throw new Error(INVALID_FOLDER);
  }
}

// Shared by the picker flow and the pre-mount re-check so the two cannot
// drift: a passing folder is a real directory (realpath === dir) outside the
// app, its resources and the plugins root. `label` names the path the user
// chose, not the one it resolved to.
export async function assertLinkableDir(
  dir: string,
  runtime: LinkDevRuntime,
  label: string = dir
): Promise<void> {
  // `dir` is canonical, so a different realpath means a symlink was
  // introduced since. A directory replaced at the same pathname is not
  // detectable this way; the checks below still run against what is there now.
  let current: string;
  try {
    current = await realpathWithVfsFallback(dir);
  } catch {
    throw new Error(FOLDER_CHANGED);
  }
  if (current !== dir) {
    // A string mismatch alone isn't proof of a change (see isSameDirectory);
    // but dir having become a symlink, even one pointing back to the same
    // real directory, is exactly the change this check exists to catch —
    // stat follows symlinks, so it can't tell the two apart; lstat first.
    let isSymlinkNow: boolean;
    try {
      isSymlinkNow = lstatSync(dir).isSymbolicLink();
    } catch {
      throw new Error(FOLDER_CHANGED);
    }
    if (isSymlinkNow || !isSameDirectory(current, dir)) {
      throw new Error(FOLDER_CHANGED);
    }
  }

  // stat the resolved path, so a symlink pointing at a file is refused here
  // rather than failing later with a manifest-parse error.
  if (!isDirectory(dir)) throw new Error(`Not a folder: ${label}`);

  // Linking inside the app bundle or its resources would let a dev link name
  // host files; inside the plugins root it would collide with install and
  // hand uninstall a folder that is not ours to delete.
  const { forbiddenRoots, pluginsRoot } = makeInstallDeps(
    runtime,
    async () => false
  );
  for (const root of [...(forbiddenRoots ?? []), pluginsRoot]) {
    // isPhysicallyInside: dir is independently supplied (the picker's
    // result), not derived from root, so there is no shared spelling for a
    // realpath fallback to recover (see isPhysicallyInside's own comment).
    if (await isPhysicallyInside(root, dir)) {
      throw new Error(FORBIDDEN_ROOT);
    }
  }
}

function isDirectory(target: string): boolean {
  try {
    return statSync(target).isDirectory();
  } catch {
    return false;
  }
}

// Native expands Windows' 8.3 short names, portable preserves them, so a
// fresh resolution can differ in spelling from an earlier one for the same
// directory with nothing actually changed. Falls back to identity (dev/ino)
// before concluding it changed. Some filesystems report no usable inode
// (ino 0), in which case there is nothing more to check than the string
// comparison that already failed.
function isSameDirectory(a: string, b: string): boolean {
  try {
    const statA = statSync(a);
    const statB = statSync(b);
    if (statA.ino === 0 && statB.ino === 0) return false;
    return statA.dev === statB.dev && statA.ino === statB.ino;
  } catch {
    return false;
  }
}

// lstat, not stat: a directory or a symlink standing in for an entry file is
// refused rather than followed.
function isRegularFile(target: string): boolean {
  try {
    return lstatSync(target).isFile();
  } catch {
    return false;
  }
}
