// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { shell } from "electron";
import log from "electron-log";

import type { WebContents } from "electron";

// Validate before shell.openExternal — it launches any registered scheme.
function isHttpUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export function openHttpUrlExternally(url: string) {
  if (isHttpUrl(url)) {
    log.info(`Opening external URL: ${url}`);
    void shell.openExternal(url);
  }
}

// Open http(s) links in the system browser instead of inside the app.
// setWindowOpenHandler covers target="_blank"/window.open; will-navigate and
// will-redirect cover <a href> clicks and redirects. Only an exact same-URL
// navigation (reload, dev HMR) is allowed: origin comparison is unsafe because
// every file: URL has the opaque origin "null", so `file://host/share/x.html`
// would "match" the app's file: origin and load attacker HTML in a window with
// the preload bridge.
export function openExternalLinks(webContents: WebContents) {
  webContents.setWindowOpenHandler((details) => {
    openHttpUrlExternally(details.url);
    return { action: "deny" };
  });

  const guard = (event: { preventDefault: () => void }, url: string) => {
    if (url === webContents.getURL()) return;
    event.preventDefault();
    openHttpUrlExternally(url);
  };

  webContents.on("will-navigate", guard);
  webContents.on("will-redirect", guard);
}
