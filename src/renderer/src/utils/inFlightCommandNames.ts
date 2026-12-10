// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { InFlightPhase, InFlightTrigger } from "@shared/inFlightCommands";
import type { TFunction } from "i18next";

const NAMED_COMMANDS: Record<string, true> = Object.assign(
  Object.create(null),
  {
    repositoryStatus: true,
    repositoryInfo: true,
    repositoryList: true,
    branchList: true,
    branchSwitch: true,
    branchDiff: true,
    branchPush: true,
    revisionHistory: true,
    revisionSync: true,
    revisionCommit: true,
    fileDiff: true,
    fileHistory: true,
    repositoryClone: true,
  }
);

export function commandName(t: TFunction, command: string): string {
  return NAMED_COMMANDS[command]
    ? t(`activity.name.${command}`)
    : t("activity.name.fallback");
}

// "background status check" for the app's own work, "branch switch" for a user's.
export function commandNameWithOrigin(
  t: TFunction,
  command: string,
  trigger: InFlightTrigger
): string {
  const name = commandName(t, command);
  return trigger === "background" ? t("activity.background", { name }) : name;
}

export function phaseLabel(t: TFunction, phase: InFlightPhase): string {
  return t(`activity.phase.${phase}`);
}
