// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export type UpdateStatusType =
  | "idle"
  | "checking"
  | "available"
  | "not-available"
  | "downloading"
  | "ready"
  | "error";

export interface UpdateInfo {
  version?: string;
  releaseDate?: string;
}

export interface UpdateStatus {
  status: UpdateStatusType;
  version?: string;
  releaseDate?: string;
  percent?: number;
  error?: string;
}

export interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
}
