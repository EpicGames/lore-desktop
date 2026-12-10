// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { RootState } from "../store";

export const revisionsIsLoadingFirstPageSelector = (state: RootState) =>
  state.revisions.pendingFirstPageReads > 0;
