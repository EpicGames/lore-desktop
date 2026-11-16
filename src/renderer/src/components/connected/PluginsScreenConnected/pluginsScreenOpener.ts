// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Whoever opens the Plugins screen records the element focus should return
// to. Reading document.activeElement when the screen mounts is not reliable:
// the Settings menu restores focus to its trigger asynchronously after the
// item press that opened the screen, so the snapshot can be a menu item that
// is about to be removed.

let opener: HTMLElement | null = null;

export function setPluginsScreenOpener(element: HTMLElement | null): void {
  opener = element;
}

export function takePluginsScreenOpener(): HTMLElement | null {
  const element = opener;
  opener = null;
  return element;
}
