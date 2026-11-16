// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { NODE_DISTANCE } from "./constants";

import type { IDayGroup } from "./groupNodesByDay";

export const olderEdgeOf = (
  days: IDayGroup[],
  index: number,
  olderEdgeWorld?: number
): number =>
  index === days.length - 1
    ? (olderEdgeWorld ?? days[index].minX - NODE_DISTANCE / 2)
    : (days[index].minX + days[index + 1].maxX) / 2;

export const newerEdgeOf = (
  days: IDayGroup[],
  index: number,
  newerEdgeWorld?: number
): number =>
  index === 0
    ? (newerEdgeWorld ?? days[0].maxX + NODE_DISTANCE / 2)
    : olderEdgeOf(days, index - 1);
