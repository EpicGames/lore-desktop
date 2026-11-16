// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Test seam for renderer-entry module resolution.
//
// loadRendererEntries takes its import function as an option and
// RendererPluginRuntime forwards deps.importRendererEntry to it, so a test
// that drives the runtime has no call site to pass a stub at. This holds the
// current stub behind a stable function the runtime can be built with before
// any test sets one.

import type { DynamicImportFn } from "../rendererEntryLoader";

const unstubbed: DynamicImportFn = (url) =>
  Promise.reject(
    new Error(`renderer entry import of "${url}" was not stubbed in this test`)
  );

let current: DynamicImportFn = unstubbed;

// Hand to `new RendererPluginRuntime({ importRendererEntry })`, or to
// loadRendererEntries' `importFn`.
export const importRendererEntry: DynamicImportFn = (url) => current(url);

// `null` restores the rejecting default; call from afterEach.
export function setRendererImport(fn: DynamicImportFn | null): void {
  current = fn ?? unstubbed;
}
