// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import semver from "semver";

export type ValidationResult =
  | { ok: true }
  | { ok: false; reason: "invalid-range"; range: string }
  | { ok: false; reason: "host-mismatch"; hostVersion: string; range: string };

export function validateEngine(
  hostVersion: string,
  range: string
): ValidationResult {
  if (!range || !semver.validRange(range)) {
    return { ok: false, reason: "invalid-range", range };
  }
  const satisfies = semver.satisfies(hostVersion, range, {
    includePrerelease: true,
  });
  if (!satisfies) {
    return { ok: false, reason: "host-mismatch", hostVersion, range };
  }
  return { ok: true };
}

export function describeValidationFailure(
  result: Exclude<ValidationResult, { ok: true }>
): string {
  if (result.reason === "invalid-range") {
    return `engines.lore range is not a valid semver range: "${result.range}"`;
  }
  return `host version ${result.hostVersion} does not satisfy engines.lore range "${result.range}"`;
}
