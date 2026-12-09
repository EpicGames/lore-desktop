// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { DATED_FETCH_CAP } from "../../utils/graph/constants";

import type { revisionHistoryRequested } from "../actions/revisionHistory";

export type RevisionHistoryPayload = ReturnType<
  typeof revisionHistoryRequested
>["payload"];

export interface IHeldWalk {
  payload: RevisionHistoryPayload;
  isParentResolution: boolean;
}

export const isBoundedWalk = ({
  date,
  length,
}: RevisionHistoryPayload): boolean =>
  (date !== undefined && date > 0) || (length !== undefined && length > 0);

export const boundWalk = (
  payload: RevisionHistoryPayload,
  cutoffDate: number | null
): RevisionHistoryPayload => {
  if (cutoffDate !== null && cutoffDate > 0) {
    return { ...payload, date: cutoffDate };
  }
  if (payload.length === undefined || payload.length <= 0) {
    return { ...payload, length: DATED_FETCH_CAP };
  }
  return payload;
};

const heldWalkKey = ({
  onlyLocal,
  branchId,
  revisionId,
}: RevisionHistoryPayload) =>
  `${onlyLocal ? "local" : "remote"}:${branchId ?? ""}:${revisionId ?? ""}`;

export const createHeldWalkQueue = () => {
  let held: IHeldWalk[] = [];
  // Every branch of the list is held until the cutoff lands; a scan per hold
  // is O(n²) over thousands of branches. Keys carry branch ids.
  let heldKeys: Record<string, true> = Object.create(null);
  return {
    hold(payload: RevisionHistoryPayload, isParentResolution: boolean) {
      const key = heldWalkKey(payload);
      if (heldKeys[key]) return false;
      heldKeys[key] = true;
      held.push({ payload, isParentResolution });
      return true;
    },
    release(): IHeldWalk[] {
      const released = held;
      held = [];
      heldKeys = Object.create(null);
      return released;
    },
    reset() {
      held = [];
      heldKeys = Object.create(null);
    },
  };
};
