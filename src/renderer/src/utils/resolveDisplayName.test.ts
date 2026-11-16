// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18n from "@renderer/utils/i18n";
import { describe, expect, it } from "vitest";

import { localOnlyAuthorName, resolveDisplayName } from "./resolveDisplayName";

const you = () => i18n.t("current.user");

describe("resolveDisplayName", () => {
  it("shows the current user for a local-only author matching the repo identity", () => {
    expect(
      resolveDisplayName({
        isLocalOnly: true,
        localIdentity: "local",
        userId: "local",
      })
    ).toBe(you());
  });

  // A copied repo keeps its original author's identity.
  it("shows a foreign local-only author verbatim instead of the current user", () => {
    expect(
      resolveDisplayName({
        isLocalOnly: true,
        localIdentity: "local",
        userId: "Alice",
      })
    ).toBe("Alice");
  });

  it("ignores the resolved name for local-only repos", () => {
    expect(
      resolveDisplayName({
        isLocalOnly: true,
        localIdentity: "local",
        userId: "local",
        resolvedName: "Stale Name",
      })
    ).toBe(you());
  });

  it("shows the resolved name when one is available", () => {
    expect(
      resolveDisplayName({ isLocalOnly: false, resolvedName: "Alice" })
    ).toBe("Alice");
  });

  it("shows the bracketed unknown-user placeholder when nothing resolves", () => {
    expect(resolveDisplayName({ isLocalOnly: false })).toBe(
      `[${i18n.t("unknown.user")}]`
    );
  });
});

describe("localOnlyAuthorName", () => {
  it("falls back to the current user when the repo identity is unknown", () => {
    expect(localOnlyAuthorName("Alice", undefined)).toBe(you());
  });

  it("falls back to the current user when the author id is missing", () => {
    expect(localOnlyAuthorName(undefined, "local")).toBe(you());
    expect(localOnlyAuthorName("", "local")).toBe(you());
    expect(localOnlyAuthorName(" , ", "local")).toBe(you());
  });

  it("maps comma-separated ids part by part", () => {
    expect(localOnlyAuthorName("local, Alice", "local")).toBe(
      `${you()}, Alice`
    );
  });

  it("compares ids exactly, not by prototype lookup", () => {
    expect(localOnlyAuthorName("toString", "local")).toBe("toString");
  });
});
