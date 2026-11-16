// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import path from "path";

// Names the OS runs or hands to an installer/launcher instead of showing as a
// folder: macOS bundles and launch files, Windows shortcuts, and the Windows
// PATHEXT set. A registered repository path is later revealed or deleted by
// key, so one of these must never be admitted under any spelling.
const LAUNCHABLE_EXTENSIONS: readonly string[] = [
  ".app",
  ".pkg",
  ".mpkg",
  ".command",
  ".terminal",
  ".webloc",
  ".workflow",
  ".lnk",
  ".url",
  ".com",
  ".exe",
  ".bat",
  ".cmd",
  ".vbs",
  ".vbe",
  ".js",
  ".jse",
  ".wsf",
  ".wsh",
  ".msc",
  ".scr",
  ".pif",
  ".cpl",
  ".msi",
  ".ps1",
  ".hta",
  ".jar",
];

export function hasLaunchableName(candidate: string): boolean {
  // Windows drops trailing dots and spaces, so "evil.exe. " resolves to evil.exe.
  const name = path
    .basename(candidate)
    .replace(/[. ]+$/, "")
    .toLowerCase();
  return LAUNCHABLE_EXTENSIONS.some((extension) => name.endsWith(extension));
}
