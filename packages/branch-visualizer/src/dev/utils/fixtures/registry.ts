// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { archivedBranchFixture } from "./archivedBranchFixture.js";
import { burstyFixture } from "./burstyFixture.js";
import { defaultFixture } from "./defaultFixture.js";
import { denseMultiYearFixture } from "./denseMultiYearFixture.js";
import { minimalHistoryFixture } from "./minimalHistoryFixture.js";
import { sparseNearEmptyMonthFixture } from "./sparseNearEmptyMonthFixture.js";
import { terminalExpansionFixture } from "./terminalExpansionFixture.js";

import type { IMockFixture } from "./types.js";

export const FIXTURES: IMockFixture[] = [
  defaultFixture,
  denseMultiYearFixture,
  burstyFixture,
  sparseNearEmptyMonthFixture,
  terminalExpansionFixture,
  minimalHistoryFixture,
];

export const registerFixture = (fixture: IMockFixture): void => {
  const index = FIXTURES.findIndex((existing) => existing.id === fixture.id);
  if (index === -1) {
    FIXTURES.push(fixture);
  } else {
    FIXTURES[index] = fixture;
  }
};

registerFixture(archivedBranchFixture);

let activeFixtureId = defaultFixture.id;

export const getActiveFixtureId = (): string => activeFixtureId;

export const setActiveFixtureId = (id: string): void => {
  if (FIXTURES.some((fixture) => fixture.id === id)) {
    activeFixtureId = id;
  }
};

export const getActiveFixture = (): IMockFixture =>
  FIXTURES.find((fixture) => fixture.id === activeFixtureId) ?? defaultFixture;
