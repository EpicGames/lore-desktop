// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithBranchStore } from "../../BranchFilterChipsConnected/__tests__/renderWithBranchStore";
import { BranchesListConnected } from "../BranchesListConnected";

vi.mock("virtua", () => ({
  Virtualizer: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const archivedCalls = () =>
  vi
    .mocked(window.api.loreInvoke)
    .mock.calls.filter(
      ([args]) =>
        (args as { loreLibArgs?: { archived?: boolean } }).loreLibArgs?.archived
    );

describe("BranchesListConnected archived filter", () => {
  it("lists archived branches once Archived is on", async () => {
    renderWithBranchStore(<BranchesListConnected currentBranch={null} />, {
      filter: { local: true, remote: false, archived: true },
    });

    await waitFor(() => expect(archivedCalls()).toHaveLength(1));
  });

  it("does not list archived branches while Archived is off", async () => {
    renderWithBranchStore(<BranchesListConnected currentBranch={null} />);

    // The mount's own branch listing proves the effects have run.
    await waitFor(() =>
      expect(
        vi
          .mocked(window.api.loreInvoke)
          .mock.calls.some(
            ([args]) =>
              (args as { loreLibCall?: string }).loreLibCall === "branchList"
          )
      ).toBe(true)
    );
    expect(archivedCalls()).toHaveLength(0);
  });
});
