// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { correlationId } from "./correlationId";

const UUID_V7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("correlationId", () => {
  it("returns a lowercase hyphenated UUID v7", () => {
    expect(correlationId()).toMatch(UUID_V7);
  });

  it("returns a distinct id on every call", () => {
    const ids = Array.from({ length: 1000 }, () => correlationId());

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("returns ids that sort lexicographically into generation order", () => {
    const ids = Array.from({ length: 1000 }, () => correlationId());

    expect(ids).toEqual([...ids].sort());
  });
});
