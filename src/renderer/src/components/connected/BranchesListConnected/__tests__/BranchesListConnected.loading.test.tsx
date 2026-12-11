// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import i18n from "@renderer/utils/i18n";
import { screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { Provider } from "react-redux";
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

describe("BranchesListConnected first frame", () => {
  it("shows the loading status before any effect has run", () => {
    const { store } = renderWithBranchStore(
      <BranchesListConnected currentBranch={null} />,
      { local: {} }
    );

    const html = renderToString(
      <I18nextProvider i18n={i18n}>
        <Provider store={store}>
          <BranchesListConnected currentBranch={null} />
        </Provider>
      </I18nextProvider>
    );

    expect(html).toContain('role="status"');
  });
});
