// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const toForwardSlashes = (path: string): string =>
  path.replace(/\\/g, "/");
