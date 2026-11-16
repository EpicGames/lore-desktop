// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { join } from "path";
import { Worker } from "worker_threads";

import log from "electron-log";

import type { UassetPreview } from "@shared/fs";

export type UassetPreviewRequest = { id: number; fullPath: string };
export type UassetPreviewResponse = {
  id: number;
  preview: UassetPreview | null;
};

type PreviewWorker = {
  worker: Worker;
  pending: Record<number, (preview: UassetPreview | null) => void>;
};

let current: PreviewWorker | null = null;
let nextId = 0;
let generation = 0;

// Captured before a read's first await; shutdown bumps it so a handler still
// awaiting when the repository unloads can't spawn a worker afterwards, even
// once FS is reinitialized.
export function uassetPreviewGeneration() {
  return generation;
}

function spawnWorker(): PreviewWorker {
  const worker = new Worker(join(__dirname, "uassetPreviewWorker.js"));
  const self: PreviewWorker = { worker, pending: {} };

  worker.on("message", ({ id, preview }: UassetPreviewResponse) => {
    self.pending[id]?.(preview);
    delete self.pending[id];
  });

  // A failed load, crash or shutdown resolves in-flight requests as "no
  // preview" rather than hanging them; the next request respawns.
  const settleAll = () => {
    if (current === self) current = null;
    for (const id of Object.keys(self.pending)) {
      self.pending[Number(id)](null);
      delete self.pending[Number(id)];
    }
  };
  worker.on("error", (error) => {
    log.error("uasset preview worker failed:", error);
    settleAll();
  });
  worker.on("exit", settleAll);

  return self;
}

export function readUassetPreview(
  fullPath: string,
  readGeneration: number
): Promise<UassetPreview | null> {
  if (readGeneration !== generation) return Promise.resolve(null);
  const target = (current ??= spawnWorker());
  const id = nextId++;
  return new Promise((resolve) => {
    target.pending[id] = resolve;
    const request: UassetPreviewRequest = { id, fullPath };
    target.worker.postMessage(request);
  });
}

export function shutdownUassetPreviewWorker() {
  generation++;
  void current?.worker.terminate();
  current = null;
}
