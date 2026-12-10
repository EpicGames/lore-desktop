// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithBranchStore } from "../../BranchFilterChipsConnected/__tests__/renderWithBranchStore";
import { BranchesListConnected } from "../BranchesListConnected";

vi.mock("virtua", () => ({
  Virtualizer: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

describe("BranchesListConnected loading state", () => {
  it("shows a loading status immediately while the branch list is empty", () => {
    renderWithBranchStore(<BranchesListConnected currentBranch={null} />, {
      local: {},
    });

    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("shows no loading status when branches are already listed", () => {
    renderWithBranchStore(<BranchesListConnected currentBranch={null} />);

    expect(screen.queryByRole("status")).toBeNull();
  });
});
