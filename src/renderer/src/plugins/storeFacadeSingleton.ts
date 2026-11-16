// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createStoreLabelRegistry } from "./storeLabelRegistry";

import type { StoreLabelRegistry } from "./storeLabelRegistry";
import type { RootState } from "../state/store";
import type { Store } from "@reduxjs/toolkit";

let registry: StoreLabelRegistry | null = null;

export function initStoreFacade(store: Store<RootState>): void {
  if (registry) return;
  registry = createStoreLabelRegistry(store, {
    dispatch: store.dispatch.bind(store),
    getState: store.getState.bind(store),
  });
}

export function getStoreLabelRegistry(): StoreLabelRegistry {
  if (!registry) {
    throw new Error(
      "[plugins] StoreLabelRegistry not initialized — call initStoreFacade first"
    );
  }
  return registry;
}
