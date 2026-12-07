// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithBranchStore } from "../../BranchFilterChipsConnected/__tests__/renderWithBranchStore";
import { BranchSelectorConnected } from "../BranchSelectorConnected";

const remoteToggle = () => screen.getByRole("button", { name: "Remote" });

describe("BranchSelectorConnected Remote toggle", () => {
  it("is off while Remote is off, and pressing it turns Remote on", () => {
    const { store } = renderWithBranchStore(<BranchSelectorConnected />);

    expect(remoteToggle().getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(remoteToggle());

    expect(store.getState().global.branchFilter.remote).toBe(true);
    expect(remoteToggle().getAttribute("aria-pressed")).toBe("true");
  });

  it("is on while Remote is on, and pressing it turns Remote off", () => {
    const { store } = renderWithBranchStore(<BranchSelectorConnected />, {
      filter: { local: true, remote: true, archived: false },
    });

    expect(remoteToggle().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(remoteToggle());

    expect(store.getState().global.branchFilter.remote).toBe(false);
  });

  it("is not offered for a local-only repo", () => {
    renderWithBranchStore(<BranchSelectorConnected />, { isLocalOnly: true });

    expect(screen.queryByRole("button", { name: "Remote" })).toBeNull();
  });
});
