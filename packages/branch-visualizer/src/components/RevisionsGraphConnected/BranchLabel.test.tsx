// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BranchLabel } from "./BranchLabel";
import { ELLIPSIS } from "../../utils/graph/constants";

import type { ILabelAppearance } from "../../utils/graph/appearance/labelAppearance";

vi.mock("../../utils/graph/measureLabelWidth", () => ({
  measureLabelWidth: (text: string) => text.length * 10,
}));

Object.defineProperty(SVGElement.prototype, "getComputedTextLength", {
  configurable: true,
  value(this: SVGElement) {
    return (this.textContent ?? "").length * 10;
  },
});

const appearance = (
  overrides: Partial<ILabelAppearance>
): ILabelAppearance => ({
  vars: { "--label-fill": "#000000", "--label-text": "#ffffff" },
  attrs: {},
  displayedName: "feature-long-name",
  color: "#000000",
  contrastText: false,
  isRevealedArchived: false,
  showSyncedCheck: false,
  showViewedEye: false,
  interactive: true,
  ...overrides,
});

const renderLabel = (maxWidth: number, overrides: Partial<ILabelAppearance>) =>
  render(
    <svg>
      <BranchLabel
        appearance={appearance(overrides)}
        x={0}
        y={0}
        maxWidth={maxWidth}
      />
    </svg>
  ).container;

describe("BranchLabel icon in a short gap", () => {
  it("keeps the icon after the ellipsis when both fit", () => {
    const container = renderLabel(30, { showViewedEye: true });
    expect(container.querySelector("text")?.textContent).toBe(ELLIPSIS);
    expect(container.querySelector('[data-icon="eye"]')).not.toBeNull();
  });

  it("drops the icon and gives its room to the name when the ellipsis and the icon do not both fit", () => {
    const container = renderLabel(29, { showViewedEye: true });
    expect(container.querySelector("text")?.textContent).toBe(`f${ELLIPSIS}`);
    expect(container.querySelector(".label-check")).toBeNull();
    expect(
      renderLabel(29, { showSyncedCheck: true }).querySelector(".label-check")
    ).toBeNull();
  });

  it("keeps the icon next to a name that fits whole", () => {
    const container = renderLabel(200, { showSyncedCheck: true });
    expect(container.querySelector("text")?.textContent).toBe(
      "feature-long-name"
    );
    expect(container.querySelector(".label-check")).not.toBeNull();
  });
});
