// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lastLoadedRepositoryBranchListSelector } from "./lastLoadedRepositorySelector";

import type { RootState } from "../store";

export const branchesIsListingSelector = (state: RootState) =>
  lastLoadedRepositoryBranchListSelector(state)?.isListingBranches ?? false;
