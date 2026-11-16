// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { IBranch, IRevision, IUser } from "../mockData.js";

export interface IMockFixture {
  id: string;
  label: string;
  branches: Record<string, IBranch>;
  revisions: Record<string, IRevision>;
  users: Record<string, IUser>;
}
