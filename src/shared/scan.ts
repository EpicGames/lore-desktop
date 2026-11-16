// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Repos over this tracked-file count skip auto-scan on load; user opts in
// via the "Scan now" banner. Count itself is cheap (tracked-tree read).
export const SCAN_AUTO_THRESHOLD = 1_000_000;

// Age at which the banner flips from "up to date" to "may be out of date".
export const SCAN_STALE_THRESHOLD_MS = 4 * 60 * 60 * 1000; // 4 hours
