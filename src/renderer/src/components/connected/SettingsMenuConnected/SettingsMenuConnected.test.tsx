// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { openPrivacySettings } from "@renderer/state/slices/observabilitySlice";
import { openPerformanceSettings } from "@renderer/state/slices/performanceSettingsSlice";
import { openPluginsScreen } from "@renderer/state/slices/pluginsScreenSlice";
import { openUpdatesModal } from "@renderer/state/slices/updatesSlice";
import i18n from "@renderer/utils/i18n";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { SettingsMenuConnected } from "./SettingsMenuConnected";

const mockDispatch = vi.fn();
let mockUpdateStatus = "idle";
let mockRemote = false;

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: (selector: (state: unknown) => unknown) =>
    selector({
      updates: { updateStatus: { status: mockUpdateStatus } },
      observability: { remote: mockRemote },
    }),
}));

beforeAll(() => {
  // jsdom lacks CSS.escape, which react-aria (EDS Menu) calls on mount.
  if (typeof globalThis.CSS === "undefined") {
    (globalThis as { CSS?: { escape: (s: string) => string } }).CSS = {
      escape: (s: string) => s,
    };
  } else if (typeof globalThis.CSS.escape !== "function") {
    globalThis.CSS.escape = (s: string) => s;
  }
});

beforeEach(() => {
  vi.clearAllMocks();
  mockUpdateStatus = "idle";
  mockRemote = false;
});

const renderMenu = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <SettingsMenuConnected />
    </I18nextProvider>
  );

// EDSProvider lazy-loads react-aria's I18nProvider under Suspense, so the
// trigger is only in the DOM after a tick.
const openMenu = async () => {
  fireEvent.click(await screen.findByTestId("settings-menu-button"));
  await screen.findByRole("menu");
};

describe("SettingsMenuConnected", () => {
  it("shows Plugins and About / Updates items with real copy", async () => {
    renderMenu();
    await openMenu();

    expect(
      screen.getByTestId("settings-menu-button").getAttribute("aria-label")
    ).toBe(i18n.t("settings.menu.aria.trigger"));
    const pluginsLabel = i18n.t("settings.menu.plugins");
    const aboutLabel = i18n.t("settings.menu.about");
    expect(pluginsLabel).not.toBe("settings.menu.plugins");
    expect(aboutLabel).not.toBe("settings.menu.about");
    expect(screen.getByText(pluginsLabel)).toBeTruthy();
    expect(screen.getByText(aboutLabel)).toBeTruthy();
  });

  it("dispatches openPluginsScreen for the Plugins item", async () => {
    renderMenu();
    await openMenu();

    fireEvent.click(screen.getByText(i18n.t("settings.menu.plugins")));

    expect(mockDispatch).toHaveBeenCalledWith(openPluginsScreen());
  });

  it("dispatches openPerformanceSettings for the Performance item", async () => {
    renderMenu();
    await openMenu();

    fireEvent.click(screen.getByText(i18n.t("settings.menu.performance")));

    expect(mockDispatch).toHaveBeenCalledWith(openPerformanceSettings());
  });

  it("dispatches openUpdatesModal for the About / Updates item", async () => {
    renderMenu();
    await openMenu();

    fireEvent.click(screen.getByText(i18n.t("settings.menu.about")));

    expect(mockDispatch).toHaveBeenCalledWith(openUpdatesModal());
  });

  it.each(["available", "ready"])(
    "renders the update dot when status is %s",
    (status) => {
      mockUpdateStatus = status;
      renderMenu();

      expect(screen.getByTestId("settings-update-dot")).toBeTruthy();
    }
  );

  it("hides the update dot when no update is pending", () => {
    renderMenu();

    expect(screen.queryByTestId("settings-update-dot")).toBeNull();
  });

  describe("privacy", () => {
    const privacyLabel = () => i18n.t("settings.menu.privacy");

    it("hides the Privacy item when diagnostics are not remote", async () => {
      renderMenu();
      await openMenu();

      expect(screen.queryByText(privacyLabel())).toBeNull();
    });

    it("shows the Privacy item when diagnostics are remote", async () => {
      mockRemote = true;
      renderMenu();
      await openMenu();

      expect(screen.getByText(privacyLabel())).toBeTruthy();
    });

    it("dispatches openPrivacySettings for the Privacy item", async () => {
      mockRemote = true;
      renderMenu();
      await openMenu();

      fireEvent.click(screen.getByText(privacyLabel()));

      expect(mockDispatch).toHaveBeenCalledWith(openPrivacySettings());
    });
  });
});
