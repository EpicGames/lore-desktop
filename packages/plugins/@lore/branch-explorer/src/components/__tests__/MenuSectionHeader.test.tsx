// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MenuSectionHeader } from "../MenuSectionHeader";

describe("MenuSectionHeader", () => {
  it("renders the title uppercased by style, not by transforming the text", () => {
    render(<MenuSectionHeader title="Branch actions" />);

    const title = screen.getByText("Branch actions");
    expect(title.style.textTransform).toBe("uppercase");
  });

  it("renders a divider alongside the title", () => {
    const { container } = render(
      <MenuSectionHeader title="Revision actions" />
    );

    expect(container.querySelectorAll("div").length).toBeGreaterThan(2);
  });
});
