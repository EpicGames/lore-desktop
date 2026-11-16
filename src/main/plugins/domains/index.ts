// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Runtime registry AND type source for cross-process aggregation.

import { app } from "./app";

export const mainDomains = [app] as const;
