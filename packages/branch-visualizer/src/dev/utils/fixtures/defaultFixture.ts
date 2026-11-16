// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mockBranches, mockRevisions, mockUsers } from "../mockData.js";

import type { IMockFixture } from "./types.js";

export const defaultFixture: IMockFixture = {
  id: "default",
  label: "Default (hand-authored)",
  branches: mockBranches,
  revisions: mockRevisions,
  users: mockUsers,
};
