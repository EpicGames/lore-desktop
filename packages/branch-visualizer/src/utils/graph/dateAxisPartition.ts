// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { applyPatch } from "./applyPatch";
import { groupNodesByDay } from "./groupNodesByDay";
import { walkDays } from "./walkDays";

import type { IDayGroup } from "./groupNodesByDay";
import type { IDateBucket } from "./walkDays";
import type { TGraphNode } from "../../types/types";

export interface IDateAxisPartition {
  buckets: IDateBucket[];
  nodes: Record<string, TGraphNode>;
  days: IDayGroup[];
  scale: number;
  locale: string;
  viewDeps: readonly unknown[];
}

export const branchMembershipKey = (branches: { id: string }[]): string =>
  branches
    .map((branch) => branch.id)
    .sort()
    .join("\u0000");

const sameViewDeps = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

const holdsEveryDayOf = (days: IDayGroup[], previous: IDayGroup[]) => {
  let index = 0;
  for (const held of previous) {
    while (index < days.length && days[index].dayMs > held.dayMs) {
      index += 1;
    }
    if (index >= days.length || days[index].dayMs !== held.dayMs) {
      return false;
    }
    index += 1;
  }
  return true;
};

export const nextDateAxisPartition = (
  nodes: Record<string, TGraphNode>,
  scale: number,
  locale: string,
  viewDeps: readonly unknown[] = [],
  previous: IDateAxisPartition | null = null
): IDateAxisPartition => {
  const days =
    previous?.nodes === nodes ? previous.days : groupNodesByDay(nodes);
  const canPatch =
    previous !== null &&
    previous.scale === scale &&
    previous.locale === locale &&
    sameViewDeps(previous.viewDeps, viewDeps) &&
    (previous.days === days || holdsEveryDayOf(days, previous.days));

  return {
    buckets: canPatch
      ? applyPatch(previous, days, scale, locale)
      : walkDays(days, scale, locale),
    nodes,
    days,
    scale,
    locale,
    viewDeps,
  };
};
