// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Character limits for text input fields. Used with @epicgames/eds-react
// TextField's `characterLimit` prop (visual counter) and `inputProps={{
// maxLength }}` (hard browser-enforced limit).

export const FIELD_LIMITS = {
  COMMIT_SUMMARY: 72,
  COMMIT_DESCRIPTION: 10_000,
  BRANCH_NAME: 255,
  REPOSITORY_NAME: 65,
  REMOTE_NAME: 255,
  SEARCH: 255,
} as const;
