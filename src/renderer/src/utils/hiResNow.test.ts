// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hiResNow } from "./hiResNow";

describe("hiResNow", () => {
  it("returns timeOrigin plus now", () => {
    vi.spyOn(performance, "now").mockReturnValue(12.5);

    expect(hiResNow()).toBe(performance.timeOrigin + 12.5);

    vi.restoreAllMocks();
  });

  it("is close to Date.now and never goes backwards", () => {
    const first = hiResNow();
    const second = hiResNow();

    expect(Math.abs(first - Date.now())).toBeLessThan(1000);
    expect(second).toBeGreaterThanOrEqual(first);
  });
});
