// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ELLIPSIS } from "./constants";
import { truncateLabelText } from "./truncateLabelText";

const WIDTHS: Record<string, number> = { W: 20, i: 2, [ELLIPSIS]: 10 };
const measure = (text: string) =>
  [...text].reduce((sum, char) => sum + (WIDTHS[char] ?? 5), 0);

describe("truncateLabelText", () => {
  it("returns the name unchanged when it fits", () => {
    expect(truncateLabelText("abcd", 20, measure)).toBe("abcd");
    expect(truncateLabelText("", 0, measure)).toBe("");
  });

  it("returns a prefix plus ellipsis whose measured width fits the budget", () => {
    const result = truncateLabelText("abcdefghij", 30, measure);
    expect(result).toBe(`abcd${ELLIPSIS}`);
    expect(measure(result)).toBeLessThanOrEqual(30);
  });

  it("shrinks past the proportional estimate when wide characters make it overshoot", () => {
    const result = truncateLabelText("WWWiiiiiii", 40, measure);
    expect(measure(result)).toBeLessThanOrEqual(40);
    expect(result).toBe(`W${ELLIPSIS}`);
  });

  it("returns only the ellipsis when no character fits beside it", () => {
    expect(truncateLabelText("WWWW", 12, measure)).toBe(ELLIPSIS);
  });

  it("still returns the ellipsis when even the ellipsis alone exceeds the budget", () => {
    expect(truncateLabelText("abcdef", 9, measure)).toBe(ELLIPSIS);
    expect(truncateLabelText("abcdef", 0, measure)).toBe(ELLIPSIS);
  });
});
