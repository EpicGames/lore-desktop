// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { Action, Reducer } from "@reduxjs/toolkit";

export type Tester<T> = (
  currentState: T,
  action: Action,
  expectedState: T
) => void;

export type SliceTester<T> = (reducer: Reducer<T>) => Tester<T>;

export const sliceTester: SliceTester<unknown> =
  (reducer) => (currentState, action, expectedState) => {
    const newState = reducer(currentState, action);
    return expect(newState).toEqual(expectedState);
  };
