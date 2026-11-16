// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { PlatformEventTag } from "../../../types/platformEvents";
import { setFilter } from "../../slices/filtersSlice";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

export const handleFilter: PlatformEventHandler = (event, storeApi) => {
  const platformEvent = event as PlatformEvent;
  if (platformEvent.tagName !== PlatformEventTag.FILTER) return;

  storeApi.dispatch(setFilter(platformEvent.data));
};
