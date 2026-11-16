// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAction } from "@reduxjs/toolkit";

export const initStoreType = "@@INIT_STORE";

export const initStore = createAction(initStoreType);
