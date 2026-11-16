// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { RootState } from "../store";

export const selectRemoteServers = (state: RootState) => state.servers.list;

export const selectHasRemoteServers = (state: RootState) =>
  state.servers.list.length > 0;
