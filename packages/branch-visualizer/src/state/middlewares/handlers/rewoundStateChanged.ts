// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { PlatformEventTag } from "../../../types/platformEvents";
import { setRewoundState } from "../../slices/revisionsSlice";

import type { PlatformEventHandler } from "./types";
import type { PlatformEvent } from "../../../types/platformEvents";

export const handleRewoundStateChanged: PlatformEventHandler = (
  event,
  storeApi
) => {
  const platformEvent = event as PlatformEvent;
  if (platformEvent.tagName !== PlatformEventTag.REWOUND_STATE_CHANGED) return;

  storeApi.dispatch(setRewoundState(platformEvent.data.rewoundState));
};
