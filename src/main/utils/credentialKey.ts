// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const REDACTED_VALUE = "[redacted]";

// Matched against the key lowercased with `_` and `-` removed, so `token`,
// `accessToken`, `api_key` and `clientSecret` match but `tokenType` does not.
const CREDENTIAL_KEY =
  /(token|secret|password|passwd|apikey|credentials?|authorization|cookie|privatekey)$/;

export const isCredentialKey = (key: string): boolean =>
  CREDENTIAL_KEY.test(key.toLowerCase().replace(/[-_]/g, ""));
