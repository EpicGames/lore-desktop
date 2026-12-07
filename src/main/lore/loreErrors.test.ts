// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  isMissingRepositoryMetadataError,
  isSwfsRelayRequiredMessage,
  isTransientConnectionError,
  stripLocationSuffix,
  stripVariantSuffix,
} from "@shared/loreErrors";
import { describe, expect, it } from "vitest";

describe("stripLocationSuffix", () => {
  it("strips a Windows-path source location (ref 21534)", () => {
    expect(
      stripLocationSuffix(
        "Unable to create a branch without a previous revision, commit something first at lore-revision\\src\\branch\\create.rs:23:1"
      )
    ).toBe(
      "Unable to create a branch without a previous revision, commit something first"
    );
  });

  it("strips a location with a wide column (ref 21534)", () => {
    expect(
      stripLocationSuffix(
        "Branch main already exists, use switch instead at lore-revision\\src\\branch\\create.rs:195:28"
      )
    ).toBe("Branch main already exists, use switch instead");
  });

  it("strips a location without a column", () => {
    expect(stripLocationSuffix("boom at path/to/file.rs:42")).toBe("boom");
  });

  it("leaves messages without a trailing location untouched", () => {
    expect(stripLocationSuffix("Branch main already exists")).toBe(
      "Branch main already exists"
    );
  });
});

describe("stripVariantSuffix", () => {
  it("still trims the technical variant suffix", () => {
    expect(stripVariantSuffix("Boom | Variant(x)")).toBe("Boom");
  });
});

describe("isTransientConnectionError", () => {
  it("matches the clone error reported in ref 20164", () => {
    expect(
      isTransientConnectionError(
        "reading immutable data: Not connected to remote: get: Failed sending command: Server returned error code 3."
      )
    ).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isTransientConnectionError("NOT CONNECTED TO REMOTE")).toBe(true);
  });

  it("does not match unrelated errors", () => {
    expect(isTransientConnectionError("Repository already exists")).toBe(false);
  });

  it("handles an undefined message", () => {
    expect(isTransientConnectionError(undefined)).toBe(false);
  });
});

describe("isMissingRepositoryMetadataError", () => {
  it("matches main's refusal for a path without .lore/.urc", () => {
    expect(
      isMissingRepositoryMetadataError(
        "Error invoking remote method 'lore:invoke': Error: authLoginInteractive: not a repository: /repo"
      )
    ).toBe(true);
  });

  it("ignores other errors", () => {
    expect(isMissingRepositoryMetadataError("Branch has diverged")).toBe(false);
    expect(isMissingRepositoryMetadataError(undefined)).toBe(false);
  });
});

describe("isSwfsRelayRequiredMessage", () => {
  it("matches Lore's generic internal refusal", () => {
    expect(isSwfsRelayRequiredMessage("Repository not found")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isSwfsRelayRequiredMessage("REPOSITORY NOT FOUND")).toBe(true);
  });

  it("does not match unrelated errors", () => {
    expect(isSwfsRelayRequiredMessage("Branch has diverged")).toBe(false);
  });

  it("handles an undefined message", () => {
    expect(isSwfsRelayRequiredMessage(undefined)).toBe(false);
  });
});
