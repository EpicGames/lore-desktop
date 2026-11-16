// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { RootState } from "../../store";
import type { Dispatch, MiddlewareAPI } from "@reduxjs/toolkit";

export type PlatformEventHandler = (
  event: unknown,
  storeApi: MiddlewareAPI<Dispatch, RootState>
) => void;
