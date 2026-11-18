// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";

import { DEBUG_DUMP_ENABLED } from "./captureConsole";
import {
  clearEventHistory,
  completePendingRequest,
  recordEvent,
  trackPendingRequest,
} from "./eventHistory";
import { extractPlatformEventTagName } from "../types/platformEvents";
import { isLoreEvent } from "../types/types";

import type { IIpcProvider, IpcCallbackPayload } from "../types/types";

const UNRECORDED_LORE_TAGS: ReadonlySet<number> = new Set([
  LoreEventTag.REVISION_HISTORY_ENTRY,
  LoreEventTag.METADATA,
]);

const recordIpcPayload = (payload: IpcCallbackPayload): void => {
  if (isLoreEvent(payload)) {
    const tag = payload.event.tag as number;
    if (tag === LoreEventTag.COMPLETE || tag === LoreEventTag.ERROR) {
      completePendingRequest(payload.commandId);
    }
    if (UNRECORDED_LORE_TAGS.has(tag)) return;
    recordEvent(`lore:${LoreEventTag[tag] ?? tag}`, {
      commandId: payload.commandId,
      data: payload.event.data,
    });
    return;
  }
  recordEvent(
    `platform:${extractPlatformEventTagName(payload.event) ?? "unparsed"}`,
    payload.event
  );
};

export const instrumentIpcProvider = (provider: IIpcProvider): IIpcProvider => {
  if (!DEBUG_DUMP_ENABLED) return provider;
  clearEventHistory();
  return {
    send(commandId, commandName, commandArgs) {
      trackPendingRequest(commandId, commandName, commandArgs);
      provider.send(commandId, commandName, commandArgs);
    },
    on(cb) {
      provider.on((payload) => {
        recordIpcPayload(payload);
        cb(payload);
      });
    },
  };
};
