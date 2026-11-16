// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export enum ConflictResolutionSide {
  OURS = "ours",
  THEIRS = "theirs",
  MANUAL = "manual",
  INDETERMINATE = "indeterminate",
}

export enum BlockResolutionChoice {
  ACCEPT_CURRENT = "accept_current",
  ACCEPT_INCOMING = "accept_incoming",
  ACCEPT_BOTH = "accept_both",
  IGNORE = "ignore",
}

export interface ConflictBlock {
  blockIndex: number;
  oursLines: string[];
  theirsLines: string[];
  baseLines: string[];
  contextBefore: string[];
  contextAfter: string[];
}

export interface BlockLineRange {
  mineStartLine: number;
  mineEndLine: number;
  theirsStartLine: number;
  theirsEndLine: number;
}

export type BlockResolutions = Record<number, BlockResolutionChoice>;

export const resolutionLabelKeys: Record<BlockResolutionChoice, string> = {
  [BlockResolutionChoice.ACCEPT_CURRENT]:
    "conflicts.resolution.currentAccepted",
  [BlockResolutionChoice.ACCEPT_INCOMING]:
    "conflicts.resolution.incomingAccepted",
  [BlockResolutionChoice.ACCEPT_BOTH]: "conflicts.resolution.bothAccepted",
  [BlockResolutionChoice.IGNORE]: "conflicts.resolution.noChangesAccepted",
};
