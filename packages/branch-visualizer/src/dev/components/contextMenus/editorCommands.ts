// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { correlationId } from "../../../utils/correlationId";
import {
  mockLorePlugin,
  SupportedLoreMethodNames,
} from "../../utils/mockBridge";

const sendEditorCommand = (method: SupportedLoreMethodNames, args: object) => {
  mockLorePlugin.invoke(correlationId(), method, JSON.stringify(args));
};

export const switchToBranch = (branchId: string) =>
  sendEditorCommand(SupportedLoreMethodNames.EDITOR_SWITCH_BRANCH, {
    id: branchId,
  });

export const mergeFromBranch = (branchId: string) =>
  sendEditorCommand(SupportedLoreMethodNames.EDITOR_MERGE_BRANCH, {
    id: branchId,
  });

export const archiveBranch = (branchId: string) =>
  sendEditorCommand(SupportedLoreMethodNames.EDITOR_ARCHIVE_BRANCH, {
    id: branchId,
  });

export const unarchiveBranch = (branchId: string) =>
  sendEditorCommand(SupportedLoreMethodNames.EDITOR_UNARCHIVE_BRANCH, {
    id: branchId,
  });
