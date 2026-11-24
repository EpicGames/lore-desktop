// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreErrorCode, LoreEventTag } from "@lore-vcs/sdk/types/enums";

import { handleEditorArchiveBranch } from "./handleEditorArchiveBranch.js";
import { handleEditorRevisionSync } from "./handleEditorRevisionSync.js";
import { handleEditorSwitchBranch } from "./handleEditorSwitchBranch.js";
import { handleEditorUnarchiveBranch } from "./handleEditorUnarchiveBranch.js";
import { handleLoreBranchInfo } from "./handleLoreBranchInfo.js";
import { handleLoreBranchList } from "./handleLoreBranchList.js";
import { handleLoreRevisionHistory } from "./handleLoreRevisionHistory.js";
import { handleLoreRevisionInfo } from "./handleLoreRevisionInfo.js";
import { handleLoreUserInfo } from "./handleLoreUserInfo.js";

import type { PlatformEvent } from "../../types/platformEvents";
import type { LoreCallbackPayload } from "../../types/types";
import type { LoreEvent } from "@lore-vcs/sdk/types/events";

export type MockPlatformPayload = {
  id: string;
  commandName: "platform:event";
  event: PlatformEvent;
};

export type MockTransportPayload = LoreCallbackPayload | MockPlatformPayload;

let deliver: ((payload: MockTransportPayload) => void) | undefined;

export const mockTransport = {
  connect(handler: (payload: MockTransportPayload) => void) {
    deliver = handler;
  },
  disconnect() {
    deliver = undefined;
  },
};

/**
 * Mock data delay configuration for testing loading states
 * Set delays in milliseconds to simulate slow network/backend
 * Set to 0 to disable delays
 */
export const MOCK_DELAYS = {
  BRANCH_LIST: 0, // Delay before sending branch list (try 2000ms to test loading)
  REVISION_HISTORY: 0, // Delay before sending each branch's revisions (try 500ms)
  USER_INFO: 0, // Delay before sending user info
  REVISION_INFO: 0, // Delay before sending revision describe
};

export interface ILoreRevisionHistoryCommandArgs {
  Branch?: string;
  Revision?: string;
  Local?: string;
  Remote?: string;
}

export interface ILoreUserInfoCommandArgs {
  Ids?: string[];
}

export const send = (correlationId: string, payload: LoreEvent) => {
  deliver?.({
    commandId: correlationId,
    commandName: "lore:event",
    event: payload,
  });
};

// COMPLETE requires an error detail; the middleware dispatches on tag only, so the empty default suffices even for non-zero status.
export const sendComplete = (correlationId: string, status = 0) => {
  send(correlationId, {
    tag: LoreEventTag.COMPLETE,
    tagName: "complete",
    data: {
      status,
      error: { errorCode: LoreErrorCode.NONE, message: "", traceLocations: [] },
    },
  });
};

export const sendEnd = (correlationId: string) => {
  send(correlationId, {
    tag: LoreEventTag.END,
    tagName: "end",
    data: { unused: 0 },
  });
};

export const sendPlatformEvent = (
  correlationId: string,
  event: PlatformEvent
) => {
  deliver?.({ id: correlationId, commandName: "platform:event", event });
};

export enum SupportedLoreMethodNames {
  LORE_BRANCH_LIST = "lore_branch_list",
  LORE_REVISION_HISTORY = "lore_revision_history",
  USER_INFO = "lore_auth_user_info",
  REVISION_INFO = "lore_revision_info",
  BRANCH_INFO = "lore_branch_info",
  EDITOR_ARCHIVE_BRANCH = "editorArchiveBranch",
  EDITOR_UNARCHIVE_BRANCH = "editorUnarchiveBranch",
  EDITOR_SWITCH_BRANCH = "editorSwitchBranch",
  EDITOR_MERGE_BRANCH = "editorMergeBranch",
  EDITOR_REVISION_SYNC = "editorRevisionSync",
  EDITOR_RESTORE_AS_LATEST = "editorRestoreAsLatest",
}

const logUnmockedCommand =
  (method: SupportedLoreMethodNames) =>
  (_correlationId: string, args: string) =>
    console.info(`[mock] ${method} has no engine simulation`, args);

const methodsMap: {
  [K in SupportedLoreMethodNames]: (
    correlationId: string,
    args: string
  ) => void;
} = {
  [SupportedLoreMethodNames.LORE_BRANCH_LIST]: (
    correlationId: string,
    args: string
  ) => {
    const delay = MOCK_DELAYS.BRANCH_LIST;
    if (delay > 0) {
      setTimeout(() => handleLoreBranchList(correlationId, args), delay);
    } else {
      handleLoreBranchList(correlationId, args);
    }
  },
  [SupportedLoreMethodNames.LORE_REVISION_HISTORY]: (
    correlationId: string,
    args: string
  ) => {
    const delay = MOCK_DELAYS.REVISION_HISTORY;
    if (delay > 0) {
      setTimeout(() => handleLoreRevisionHistory(correlationId, args), delay);
    } else {
      handleLoreRevisionHistory(correlationId, args);
    }
  },
  [SupportedLoreMethodNames.USER_INFO]: (
    correlationId: string,
    args: string
  ) => {
    const delay = MOCK_DELAYS.USER_INFO;
    if (delay > 0) {
      setTimeout(() => handleLoreUserInfo(correlationId, args), delay);
    } else {
      handleLoreUserInfo(correlationId, args);
    }
  },
  [SupportedLoreMethodNames.REVISION_INFO]: (
    correlationId: string,
    args: string
  ) => {
    const delay = MOCK_DELAYS.REVISION_INFO;
    if (delay > 0) {
      setTimeout(() => handleLoreRevisionInfo(correlationId, args), delay);
    } else {
      handleLoreRevisionInfo(correlationId, args);
    }
  },
  [SupportedLoreMethodNames.BRANCH_INFO]: (
    correlationId: string,
    args: string
  ) => {
    handleLoreBranchInfo(correlationId, args);
  },
  [SupportedLoreMethodNames.EDITOR_ARCHIVE_BRANCH]: (
    correlationId: string,
    args: string
  ) => {
    handleEditorArchiveBranch(correlationId, args);
  },
  [SupportedLoreMethodNames.EDITOR_UNARCHIVE_BRANCH]: (
    correlationId: string,
    args: string
  ) => {
    handleEditorUnarchiveBranch(correlationId, args);
  },
  [SupportedLoreMethodNames.EDITOR_SWITCH_BRANCH]: (
    correlationId: string,
    args: string
  ) => {
    handleEditorSwitchBranch(correlationId, args);
  },
  [SupportedLoreMethodNames.EDITOR_MERGE_BRANCH]: logUnmockedCommand(
    SupportedLoreMethodNames.EDITOR_MERGE_BRANCH
  ),
  [SupportedLoreMethodNames.EDITOR_REVISION_SYNC]: (
    correlationId: string,
    args: string
  ) => {
    handleEditorRevisionSync(correlationId, args);
  },
  [SupportedLoreMethodNames.EDITOR_RESTORE_AS_LATEST]: logUnmockedCommand(
    SupportedLoreMethodNames.EDITOR_RESTORE_AS_LATEST
  ),
};

export const mockLorePlugin = {
  invoke(
    correlationId: string,
    method: SupportedLoreMethodNames,
    args: string
  ) {
    const handler = methodsMap[method];
    if (!handler) {
      console.warn(`[mock] no handler registered for method: ${method}`);
      return;
    }
    handler(correlationId, args);
  },
};
