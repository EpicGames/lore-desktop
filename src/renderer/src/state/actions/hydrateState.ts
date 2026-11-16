// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAction } from "@reduxjs/toolkit";

export const hydrateState = createAction<Partial<unknown>>("HYDRATE_STATE");
