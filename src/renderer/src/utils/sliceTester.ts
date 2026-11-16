// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { expect } from "vitest";

import type { Action, Reducer } from "@reduxjs/toolkit";

export type Tester<T> = (
  currentState: T | undefined,
  action: Action,
  expectedState: T
) => void;

export const sliceTester =
  <T>(reducer: Reducer<T>): Tester<T> =>
  (currentState, action, expectedState) => {
    const newState = reducer(currentState, action);
    expect(newState).toEqual(expectedState);
  };
