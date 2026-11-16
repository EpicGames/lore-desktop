// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export type AppSettings = {
  width?: number;
  height?: number;
  isMaximized?: boolean;
  fileBrowserSidebarWidth?: number;
  pendingUpdateVersion?: string;
};

export type RuntimeSettings = {
  token?: string;
  pluginDevPath?: string[];
};
