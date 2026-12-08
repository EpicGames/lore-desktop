// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Epoch ms at sub-ms resolution, comparable with main-process marks taken the
// same way; Date.now() is too coarse to order marks a few ms apart.
export const hiResNow = (): number =>
  performance.timeOrigin + performance.now();
