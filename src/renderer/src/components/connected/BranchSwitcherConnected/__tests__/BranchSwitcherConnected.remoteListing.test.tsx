// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithBranchStore } from "../../BranchFilterChipsConnected/__tests__/renderWithBranchStore";
import { BranchSwitcherConnected } from "../BranchSwitcherConnected";
import { stubVirtuaLayout } from "./stubVirtuaLayout";

const open = () => fireEvent.click(screen.getByRole("button"));
const REMOTE_ONLY = { local: false, remote: true, archived: false };

stubVirtuaLayout({ viewportHeight: 340, rowHeight: 34 });

describe("BranchSwitcherConnected with only Remote on", () => {
  it("shows the loading spinner, not No results, while remote branches stream", () => {
    renderWithBranchStore(<BranchSwitcherConnected />, {
      filter: REMOTE_ONLY,
      remoteStatus: { listing: true },
    });
    open();

    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(screen.queryByText("No results")).toBeNull();
  });

  it("shows No results once no remote stream is running", () => {
    renderWithBranchStore(<BranchSwitcherConnected />, {
      filter: REMOTE_ONLY,
      remoteStatus: { listing: true },
      remoteStream: false,
    });
    open();

    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText("No results")).toBeTruthy();
  });
});
