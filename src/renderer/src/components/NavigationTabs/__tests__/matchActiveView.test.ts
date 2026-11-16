// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { matchActiveView } from "../matchActiveView";

const REPO = "/repository/repo-1";

describe("matchActiveView", () => {
  it("matches the built-in branches view on the exact branches path", () => {
    expect(matchActiveView(`${REPO}/branches`, [`${REPO}/branches`])).toBe(
      `${REPO}/branches`
    );
  });

  it("matches the branches view on a child route (prefix-aware)", () => {
    expect(
      matchActiveView(`${REPO}/branches/new/main`, [`${REPO}/branches`])
    ).toBe(`${REPO}/branches`);
  });

  it("returns the matching plugin-view path when the URL is a plugin view route", () => {
    const pluginPath = `${REPO}/page/%40urc%2Fexplorer/graph`;
    expect(
      matchActiveView(`${pluginPath}`, [`${REPO}/branches`, pluginPath])
    ).toBe(pluginPath);
  });

  it("returns null for an unrelated path", () => {
    expect(
      matchActiveView(`${REPO}/revisions`, [`${REPO}/branches`])
    ).toBeNull();
  });

  it("does not match a path that only shares a non-segment prefix", () => {
    expect(
      matchActiveView(`${REPO}/branches-archive`, [`${REPO}/branches`])
    ).toBeNull();
  });

  it("returns the first matching candidate", () => {
    const a = `${REPO}/branches`;
    const b = `${REPO}/page/x/y`;
    expect(matchActiveView(b, [a, b])).toBe(b);
  });

  it("prefers an exact match over a prefix match regardless of order", () => {
    const parent = `${REPO}/branches`;
    const child = `${REPO}/branches/new`;
    expect(matchActiveView(child, [parent, child])).toBe(child);
  });
});
