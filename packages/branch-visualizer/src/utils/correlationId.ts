// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { v7 as uuidv7 } from "uuid";

export const correlationId = (): string => uuidv7();
