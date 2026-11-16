// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Runtime registry AND type source — the aggregation file derives
// HostData/HostEvents/HostCommands from these literals.

import { app } from "./app";
import { org } from "./org";
import { repository } from "./repository";
import { workspace } from "./workspace";

export const rendererDomains = [repository, app, org, workspace] as const;
