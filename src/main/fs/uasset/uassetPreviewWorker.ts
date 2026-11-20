// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT
//
// worker_threads entry that reads and parses .uasset/.umap files off the main
// process event loop, so a multi-hundred-MB asset never blocks IPC.

import { parentPort } from "worker_threads";

import { parseUassetPreview } from "./parseUassetPreview";
import { readFileHead } from "./readFileHead";

import type {
  UassetPreviewRequest,
  UassetPreviewResponse,
} from "./uassetPreview";
import type { UassetPreview } from "@shared/fs";

// The summary, name table and thumbnail all sit in the package header at the
// start of the file, so the preview never needs the export data behind it.
// Bounds the read, the scan and the worker's memory for any asset size.
const MAX_PREVIEW_READ_BYTES = 64 * 1024 * 1024;

const port = parentPort;
if (!port) throw new Error("uassetPreviewWorker must run as a worker thread");

const handle = async ({ id, fullPath }: UassetPreviewRequest) => {
  let preview: UassetPreview | null = null;
  try {
    preview = parseUassetPreview(
      await readFileHead(fullPath, MAX_PREVIEW_READ_BYTES)
    );
  } catch {
    // Unreadable file: the renderer falls back to the generic binary view.
  }
  const response: UassetPreviewResponse = { id, preview };
  port.postMessage(
    response,
    preview?.thumbnail ? [preview.thumbnail.data] : []
  );
};

// Serialized so peak memory is one asset. Only the newest requests stay queued:
// the main process can't cancel an IPC read the renderer abandoned, so without
// a cap the current selection would wait behind every asset clicked past. The
// cap covers the conflict view, which previews up to 3 sides at once.
const MAX_QUEUED = 3;
const queued: UassetPreviewRequest[] = [];
let running = false;

const drain = async () => {
  running = true;
  let request: UassetPreviewRequest | undefined;
  while ((request = queued.shift())) await handle(request);
  running = false;
};

port.on("message", (request: UassetPreviewRequest) => {
  queued.push(request);
  for (const stale of queued.splice(0, queued.length - MAX_QUEUED)) {
    const response: UassetPreviewResponse = { id: stale.id, preview: null };
    port.postMessage(response);
  }
  if (!running) void drain();
});
