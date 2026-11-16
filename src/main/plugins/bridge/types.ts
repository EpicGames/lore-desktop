// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared primitive consumed by every bridge namespace factory here.
// Disposal checks are exposed as methods rather than raw flags, so a
// factory just calls guardDisposed and unwinds through the thrown error.

export interface BridgeCommon {
  readonly pluginId: string;
  isDisposed(): boolean;
  // Throws if the bridge has been disposed; the message includes pluginId +
  // operation so authors can trace the misuse to their own code.
  guardDisposed(operation: string): void;
}
