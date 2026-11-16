// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeAll, describe, expect, it } from "vitest";

import { NavigationTabs } from "../NavigationTabs";

import type { INavigationTabsProps } from "../NavigationTabs";

// jsdom lacks CSS.escape, which react-aria (EDS Menu) calls on mount.
beforeAll(() => {
  if (typeof globalThis.CSS === "undefined") {
    (globalThis as { CSS?: { escape: (s: string) => string } }).CSS = {
      escape: (s: string) => s,
    };
  } else if (typeof globalThis.CSS.escape !== "function") {
    globalThis.CSS.escape = (s: string) => s;
  }
});

const BRANCHES = "/repository/repo-1/branches";
const EXPLORER = "/repository/repo-1/page/%40urc%2Fexplorer/graph";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}</div>;
}

function renderTabs(props: INavigationTabsProps, initialPath = BRANCHES) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="*" element={<NavigationTabs {...props} />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>
  );
}

const singleViewTabs: INavigationTabsProps = {
  currentPath: BRANCHES,
  tabsData: [{ label: "Branches", path: BRANCHES }],
};

const twoViewTabs: INavigationTabsProps = {
  currentPath: BRANCHES,
  tabsData: [
    {
      label: "Branches",
      path: BRANCHES,
      views: [
        {
          label: "List view",
          description: "Displays branches as a list",
          path: BRANCHES,
        },
        {
          label: "Explorer view",
          description: "Displays branches in a visualizer",
          path: EXPLORER,
        },
      ],
    },
  ],
};

describe("NavigationTabs view switcher", () => {
  it("renders no view-switcher trigger for a single-view tab", () => {
    renderTabs(singleViewTabs);
    expect(screen.queryByRole("button", { name: /view-switcher/i })).toBeNull();
  });

  it("renders a chevron trigger for a two-view tab", () => {
    renderTabs(twoViewTabs);
    expect(screen.getByRole("button", { name: /view-switcher/i })).toBeTruthy();
  });

  it("lists both views with labels and descriptions, built-in first", () => {
    renderTabs(twoViewTabs);
    fireEvent.click(screen.getByRole("button", { name: /view-switcher/i }));

    const items = screen.getAllByRole("menuitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("List view")).toBeTruthy();
    expect(
      within(items[0]).getByText("Displays branches as a list")
    ).toBeTruthy();
    expect(within(items[1]).getByText("Explorer view")).toBeTruthy();
  });

  it("checkmarks the view matching the current URL", () => {
    renderTabs(twoViewTabs, BRANCHES);
    fireEvent.click(screen.getByRole("button", { name: /view-switcher/i }));
    const items = screen.getAllByRole("menuitem");
    expect(within(items[0]).queryByTestId("view-checkmark")).toBeTruthy();
    expect(within(items[1]).queryByTestId("view-checkmark")).toBeNull();
  });

  it("navigates to a view's path when its menu row is selected", () => {
    renderTabs(twoViewTabs);
    fireEvent.click(screen.getByRole("button", { name: /view-switcher/i }));
    fireEvent.click(screen.getByText("Explorer view"));

    expect(screen.getByTestId("location").textContent).toBe(EXPLORER);
  });

  it("does not navigate the tab when the switcher chevron is clicked", () => {
    renderTabs(twoViewTabs, "/other");
    fireEvent.click(screen.getByRole("button", { name: /view-switcher/i }));

    expect(screen.getByTestId("location").textContent).toBe("/other");
    expect(screen.getAllByRole("menuitem")).toHaveLength(2);
  });
});
