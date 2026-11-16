// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Above this many changed files a files tree opens collapsed. FilesTree is not
// virtualised, so auto-expanding mounts one component per file in a single
// commit and can exhaust renderer memory. Mitigation until it is virtualised.
export const AUTO_EXPAND_MAX_FILES = 2_000;
