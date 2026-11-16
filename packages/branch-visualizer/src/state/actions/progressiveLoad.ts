// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAction } from "@reduxjs/toolkit";

export type ProgressiveLoadPayload = { visibleSpan: number } | undefined;

export const progressiveLoadRequested = createAction<ProgressiveLoadPayload>(
  "revisions/progressiveLoadRequested"
);

export type ProgressiveLoadRequestedType = ReturnType<
  typeof progressiveLoadRequested
>;
