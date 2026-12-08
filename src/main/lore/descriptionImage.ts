// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { randomUUID } from "crypto";

import { lore } from "@lore-vcs/sdk";
import { LoreErrorCode, LoreEventTag } from "@lore-vcs/sdk/types/enums";
import {
  isDescriptionImageAddress,
  type DescriptionImageMimeType,
  type DescriptionImageRefusal,
  type DescriptionImageResult,
} from "@shared/descriptionImage";
import { ipcEvent } from "@shared/ipcEvents";
import log from "electron-log";

import type { CommandObservability } from "../observability/wiring";
import type {
  LoreEvent,
  LoreRepositoryDataEventData,
  LoreStorageGetDataEventData,
  LoreStorageGetHeaderEventData,
  LoreStorageGetItemCompleteEventData,
  LoreStorageOpenedEventData,
} from "@lore-vcs/sdk/types/events";

export type DescriptionImageSdk = Pick<
  typeof lore,
  "repositoryInfo" | "storageOpen" | "storageGet" | "storageClose"
>;

// Matches the web client's image upload limit, so no legitimately uploaded
// image exceeds it.
export const MAX_DESCRIPTION_IMAGE_BYTES = 10 * 1024 * 1024;

// Bounds main's memory to roughly MAX_CONCURRENT_READS images whatever the
// caller sends: the renderer and plugins share window.api.
const MAX_CONCURRENT_READS = 3;
const MAX_QUEUED_READS = 32;

const GET_ITEM_ID = 1;

// Same clock as the command timeline.
const epochNow = () => performance.timeOrigin + performance.now();

interface RepositoryRemote {
  repositoryPath: string;
  repositoryId: string;
  remoteUrl: string;
}

class DescriptionImageRefused extends Error {
  readonly reason: DescriptionImageRefusal;

  constructor(reason: DescriptionImageRefusal, detail: string) {
    super(detail);
    this.reason = reason;
  }
}

const startsWith = (bytes: Uint8Array, signature: number[], at = 0) =>
  bytes.length >= at + signature.length &&
  signature.every((byte, i) => bytes[at + i] === byte);

const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));

// Magic numbers only; whatever the store or uploader claimed is ignored, so
// SVG, HTML or anything else scriptable can never be handed to an <img>.
function sniffImageMimeType(
  bytes: Uint8Array
): DescriptionImageMimeType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (
    startsWith(bytes, ascii("GIF87a")) ||
    startsWith(bytes, ascii("GIF89a"))
  ) {
    return "image/gif";
  }
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) {
    return "image/webp";
  }
  return null;
}

function resized(buffer: Uint8Array<ArrayBuffer>, used: number, size: number) {
  const next = new Uint8Array(size);
  next.set(buffer.subarray(0, used));
  return next;
}

const isCovered = (covered: Uint8Array, position: number) =>
  (covered[position >> 3] & (1 << (position & 7))) !== 0;

// Reassembles streamed fragments in place: preallocated from the header so a
// read holds one copy of the image, grown (doubling, capped) if the header
// under-reports, trimmed if it over-reports. A one-bit-per-byte coverage map
// (at most cap/8 bytes, whatever the fragment count) makes a gap or a
// disagreeing overlap a refusal rather than zero-filled or overwritten bytes.
function createContentAssembler() {
  let content = new Uint8Array(0);
  let covered = new Uint8Array(0);
  let contentLength = 0;
  let received = 0;

  const ensureCapacity = (size: number) => {
    if (size <= content.length) return;
    content = resized(content, contentLength, size);
    covered = resized(covered, covered.length, Math.ceil(size / 8));
  };

  return {
    reserve(sizeContent: number) {
      if (sizeContent > MAX_DESCRIPTION_IMAGE_BYTES) {
        throw new DescriptionImageRefused(
          "too-large",
          `header reports ${sizeContent} bytes`
        );
      }
      ensureCapacity(sizeContent);
    },

    write(offset: number, bytes: Uint8Array) {
      if (!Number.isSafeInteger(offset) || offset < 0) {
        throw new DescriptionImageRefused(
          "failed",
          `fragment at invalid offset ${offset}`
        );
      }
      const end = offset + bytes.length;
      // The header is advisory; the cap holds on what actually arrived.
      received += bytes.length;
      if (
        received > MAX_DESCRIPTION_IMAGE_BYTES ||
        end > MAX_DESCRIPTION_IMAGE_BYTES
      ) {
        throw new DescriptionImageRefused(
          "too-large",
          `received more than ${MAX_DESCRIPTION_IMAGE_BYTES} bytes`
        );
      }
      if (end > content.length) {
        ensureCapacity(
          Math.min(
            Math.max(end, content.length * 2),
            MAX_DESCRIPTION_IMAGE_BYTES
          )
        );
      }
      for (let i = 0; i < bytes.length; i++) {
        const position = offset + i;
        if (isCovered(covered, position)) {
          if (content[position] !== bytes[i]) {
            throw new DescriptionImageRefused(
              "failed",
              `overlapping fragments disagree at byte ${position}`
            );
          }
        } else {
          content[position] = bytes[i];
          covered[position >> 3] |= 1 << (position & 7);
        }
      }
      contentLength = Math.max(contentLength, end);
    },

    finish(): Uint8Array<ArrayBuffer> {
      for (let position = 0; position < contentLength; position++) {
        // Whole bytes of the map first: a contiguous read checks 1/8 of it.
        if (position % 8 === 0 && position + 8 <= contentLength) {
          if (covered[position >> 3] === 0xff) {
            position += 7;
            continue;
          }
        }
        if (!isCovered(covered, position)) {
          throw new DescriptionImageRefused(
            "failed",
            `content has a gap at byte ${position} of ${contentLength}`
          );
        }
      }
      // Exact size: IPC's structured clone copies the whole backing buffer,
      // not just a view's range.
      return contentLength === content.length
        ? content
        : content.slice(0, contentLength);
    },
  };
}

// Diagnostics must never break the read they observe.
function observe(fn: () => void) {
  try {
    fn();
  } catch {
    // A recorder fault only costs the record.
  }
}

interface DirectCall {
  globals: { repositoryPath: string; correlationId?: string };
  event(event: LoreEvent): void;
  // The COMPLETE status, 1 when none arrived.
  end(): number;
}

// One timeline record per direct SDK call, so description image reads show up
// next to invoked commands. Without a recorder the call is left exactly as before.
function startDirectCall(
  recorder: CommandObservability | undefined,
  command: string,
  repositoryPath: string
): DirectCall {
  if (!recorder) {
    return { globals: { repositoryPath }, event: () => {}, end: () => 1 };
  }
  const { timeline } = recorder;
  const correlationId = randomUUID();
  // Not a renderer id: these calls never pass through LORE_INVOKE.
  const commandId = `main-direct-${correlationId}`;
  let status = 1;
  observe(() => {
    timeline.start(commandId, {
      command,
      lane: "main-direct",
      correlationId,
      repositoryRoot: repositoryPath,
      receivedAt: epochNow(),
    });
    timeline.mark(commandId, "dispatched");
  });
  return {
    globals: { repositoryPath, correlationId },
    event(event) {
      observe(() => timeline.event(commandId, event));
      if (event.tag === LoreEventTag.COMPLETE) status = event.data.status;
    },
    end() {
      observe(() => {
        timeline.end(commandId, { status, cancelled: false });
        // No renderer settles these calls, so emit now instead of after the
        // handled timeout, which a quit inside that window would lose.
        timeline.handled(commandId, epochNow());
      });
      return status;
    },
  };
}

export function createDescriptionImageReader(
  sdk: DescriptionImageSdk,
  recorder?: CommandObservability
) {
  let cachedRemote: RepositoryRemote | null = null;

  const trackHandle = (handleId: number, repositoryPath: string) =>
    observe(() =>
      recorder?.handles.add({
        handleId,
        kind: "store",
        repositoryRoot: repositoryPath,
        command: "storageOpen",
        lane: "main-direct",
        openedAt: epochNow(),
      })
    );
  const untrackHandle = (handleId: number) =>
    observe(() => recorder?.handles.remove(handleId));

  const resolveRemote = async (
    repositoryPath: string
  ): Promise<RepositoryRemote> => {
    if (cachedRemote?.repositoryPath === repositoryPath) return cachedRemote;

    let data: LoreRepositoryDataEventData | undefined;
    const call = startDirectCall(recorder, "repositoryInfo", repositoryPath);
    try {
      for await (const event of sdk
        .repositoryInfo(call.globals, {})
        .asyncIter()) {
        call.event(event);
        if (event.tag === LoreEventTag.REPOSITORY_DATA) {
          data = event.data as LoreRepositoryDataEventData;
        }
      }
    } finally {
      call.end();
    }
    const repositoryId = data ? String(data.id) : "";
    const remoteUrl = data ? String(data.remoteUrl) : "";
    if (!repositoryId || !remoteUrl) {
      throw new DescriptionImageRefused(
        "failed",
        "repositoryInfo reported no repository id or remote URL"
      );
    }
    cachedRemote = { repositoryPath, repositoryId, remoteUrl };
    return cachedRemote;
  };

  const readBytes = async (
    address: string,
    repositoryPath: string,
    remote: RepositoryRemote
  ): Promise<Uint8Array<ArrayBuffer>> => {
    const [hash, context] = address.split("-");
    let handleId: number | undefined;

    try {
      const open = startDirectCall(recorder, "storageOpen", repositoryPath);
      try {
        for await (const event of sdk
          .storageOpen(open.globals, {
            repositoryPath,
            hasRemoteConfig: true,
            remoteConfig: { remoteUrl: remote.remoteUrl },
          })
          .asyncIter()) {
          open.event(event);
          if (event.tag === LoreEventTag.STORAGE_OPENED) {
            handleId = (event.data as LoreStorageOpenedEventData).handleId;
            trackHandle(handleId, repositoryPath);
          }
        }
      } finally {
        open.end();
      }
      if (handleId === undefined) {
        throw new DescriptionImageRefused(
          "failed",
          "storageOpen did not report a handle"
        );
      }

      const content = createContentAssembler();
      let itemError: { errorCode: number; message: string } | undefined;
      const get = startDirectCall(recorder, "storageGet", repositoryPath);
      try {
        const iterable = sdk
          .storageGet(get.globals, {
            handle: { handleId },
            items: [
              {
                id: GET_ITEM_ID,
                partition: remote.repositoryId,
                address: { hash, context },
                offset: 0,
                length: 0,
                // Per-fragment GET_DATA so the cap is enforced on bytes as
                // they arrive, not after the whole body is reassembled.
                streaming: true,
                // Don't persist description media into the working copy's store.
                localCache: false,
                dataOut: { ptr: new Uint8Array(0), len: 0 },
              },
            ],
          })
          .asyncIter();

        // Throwing out of the loop returns the iterator, which stops delivery;
        // the native read itself cannot be cancelled.
        for await (const event of iterable) {
          get.event(event);
          if (event.tag === LoreEventTag.STORAGE_GET_HEADER) {
            const { sizeContent } = event.data as LoreStorageGetHeaderEventData;
            content.reserve(sizeContent);
          } else if (event.tag === LoreEventTag.STORAGE_GET_DATA) {
            const { offset, bytes } = event.data as LoreStorageGetDataEventData;
            content.write(offset, bytes);
          } else if (event.tag === LoreEventTag.STORAGE_GET_ITEM_COMPLETE) {
            const { error } = event.data as LoreStorageGetItemCompleteEventData;
            if (error.errorCode !== LoreErrorCode.NONE) {
              itemError = {
                errorCode: error.errorCode,
                message: error.message,
              };
            }
          }
        }
      } finally {
        get.end();
      }

      if (itemError) {
        throw new DescriptionImageRefused(
          itemError.errorCode === LoreErrorCode.ADDRESS_NOT_FOUND
            ? "not-found"
            : "failed",
          `storageGet failed (${itemError.errorCode}): ${itemError.message}`
        );
      }
      return content.finish();
    } finally {
      if (handleId !== undefined) {
        const close = startDirectCall(recorder, "storageClose", repositoryPath);
        try {
          for await (const event of sdk
            .storageClose(close.globals, { handle: { handleId } })
            .asyncIter()) {
            // Drained so the close completes; observed only for the record.
            close.event(event);
          }
        } catch (error) {
          log.warn("Failed to close the description image store", error);
        } finally {
          if (close.end() === 0) untrackHandle(handleId);
        }
      }
    }
  };

  const readImage = async (
    address: string,
    repositoryPath: string
  ): Promise<DescriptionImageResult> => {
    try {
      const remote = await resolveRemote(repositoryPath);
      const bytes = await readBytes(address, repositoryPath, remote);
      const mimeType = sniffImageMimeType(bytes);
      if (!mimeType) {
        throw new DescriptionImageRefused(
          "unsupported-type",
          `content of ${bytes.length} bytes is not PNG, JPEG, GIF or WebP`
        );
      }
      // The partition actually read, so the renderer can tell a result for
      // the repository it asked about from one that raced a repository switch.
      return { ok: true, mimeType, bytes, repositoryId: remote.repositoryId };
    } catch (error) {
      if (error instanceof DescriptionImageRefused) {
        log.warn(
          `Refused description image ${address}: ${error.reason} (${error.message})`
        );
        return { ok: false, reason: error.reason };
      }
      log.error(`Failed to read description image ${address}`, error);
      return { ok: false, reason: "failed" };
    }
  };

  // Keyed by repository and address; the key is only ever a validated address
  // and main's own repository path.
  const inFlight = new Map<string, Promise<DescriptionImageResult>>();
  const waiting: Array<() => void> = [];
  let active = 0;

  // Admission and reservation in one synchronous step: the slot (running or
  // queued) is counted before the caller awaits anything, so a burst of calls
  // in one turn can't all pass the bound. null means refuse.
  const reserveSlot = (): Promise<void> | null => {
    if (active < MAX_CONCURRENT_READS) {
      active++;
      return Promise.resolve();
    }
    if (waiting.length >= MAX_QUEUED_READS) return null;
    return new Promise((resolve) => waiting.push(resolve));
  };

  // Hands the slot straight to the next waiter, so `active` only drops when
  // nobody is queued.
  const releaseSlot = () => {
    const next = waiting.shift();
    if (next) next();
    else active--;
  };

  return async (
    address: unknown,
    repositoryPath: string
  ): Promise<DescriptionImageResult> => {
    // Before anything else: an invalid argument must start no SDK call.
    if (!isDescriptionImageAddress(address)) {
      log.warn("Refused description image: malformed address");
      return { ok: false, reason: "invalid-address" };
    }
    if (!repositoryPath) {
      return { ok: false, reason: "no-repository" };
    }

    const key = `${repositoryPath}\0${address}`;
    const shared = inFlight.get(key);
    if (shared) return shared;

    const slot = reserveSlot();
    if (!slot) {
      log.warn(`Refused description image ${address}: busy`);
      return { ok: false, reason: "busy" };
    }

    const pending = (async () => {
      await slot;
      try {
        return await readImage(address, repositoryPath);
      } finally {
        releaseSlot();
        inFlight.delete(key);
      }
    })();
    inFlight.set(key, pending);
    return pending;
  };
}

let currentIpcMain: Electron.IpcMain | null = null;

export function initDescriptionImageIPC(
  ipcMain: Electron.IpcMain,
  getRepositoryPath: () => string,
  sdk: DescriptionImageSdk = lore,
  recorder?: CommandObservability
) {
  const read = createDescriptionImageReader(sdk, recorder);
  currentIpcMain = ipcMain;
  // The renderer supplies only the address; the repository is always main's
  // currently loaded one.
  ipcMain.handle(ipcEvent.REVISION_DESCRIPTION_IMAGE, (_event, address) =>
    read(address, getRepositoryPath())
  );
}

export function shutdownDescriptionImageIPC() {
  currentIpcMain?.removeHandler(ipcEvent.REVISION_DESCRIPTION_IMAGE);
  currentIpcMain = null;
}
