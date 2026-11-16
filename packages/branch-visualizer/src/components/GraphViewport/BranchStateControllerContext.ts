// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createContext } from "react";

import type { IBranchStateController } from "../../utils/graph/branchStateController";

export const BranchStateControllerContext =
  createContext<IBranchStateController | null>(null);
