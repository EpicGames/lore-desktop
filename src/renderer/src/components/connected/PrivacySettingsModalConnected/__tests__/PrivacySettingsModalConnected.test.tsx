// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import {
  closePrivacySettings,
  consentChosen,
  initialStateValue,
  type IObservabilityState,
} from "@renderer/state/slices/observabilitySlice";
import config from "@shared/config";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ReactNode } from "react";

const dispatch = vi.fn();
let observability: IObservabilityState;

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatch,
  useAppSelector: (selector: (state: unknown) => unknown) =>
    selector({ observability }),
}));

vi.mock("@epicgames/eds-react", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  EDSProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Modal: ({
    children,
    isOpen,
    "aria-label": ariaLabel,
  }: {
    children: ReactNode;
    isOpen: boolean;
    "aria-label"?: string;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={ariaLabel}>
        {children}
      </div>
    ) : null,
  Text: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  ModalHeader: () => null,
  ModalContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  ModalFooter: ({ closeButton }: { closeButton: ReactNode }) => (
    <>{closeButton}</>
  ),
  Link: ({
    children,
    onClick,
  }: {
    children: ReactNode;
    onClick: () => void;
  }) => (
    <a role="link" onClick={onClick}>
      {children}
    </a>
  ),
  Button: ({
    children,
    onClick,
  }: {
    children: ReactNode;
    onClick?: () => void;
  }) => <button onClick={onClick}>{children}</button>,
  Switch: ({
    checked,
    onChange,
    label,
  }: {
    checked: boolean;
    onChange: (checked: boolean) => void;
    label: string;
  }) => (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    />
  ),
}));

const { PrivacySettingsModalConnected } =
  await import("../PrivacySettingsModalConnected");

const SWITCH = "observability.privacy.shareSwitch";

describe("PrivacySettingsModalConnected", () => {
  beforeEach(() => {
    observability = { ...initialStateValue, remote: true, privacyOpen: true };
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    dispatch.mockReset();
  });

  it("renders nothing when not remote", () => {
    observability = { ...observability, remote: false };

    const { container } = render(<PrivacySettingsModalConnected />);

    expect(container.innerHTML).toBe("");
  });

  it("renders nothing when closed", () => {
    observability = { ...observability, privacyOpen: false };

    const { container } = render(<PrivacySettingsModalConnected />);

    expect(container.innerHTML).toBe("");
  });

  it.each([
    ["granted", "true"],
    ["denied", "false"],
    [undefined, "false"],
  ] as const)("reflects choice %s in the switch", (choice, checked) => {
    observability = { ...observability, choice };

    render(<PrivacySettingsModalConnected />);

    expect(
      screen.getByRole("switch", { name: SWITCH }).getAttribute("aria-checked")
    ).toBe(checked);
  });

  it("denies immediately when toggled off", () => {
    observability = { ...observability, choice: "granted" };
    render(<PrivacySettingsModalConnected />);

    fireEvent.click(screen.getByRole("switch", { name: SWITCH }));

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(consentChosen("denied"));
  });

  it("grants immediately when toggled on", () => {
    observability = { ...observability, choice: "denied" };
    render(<PrivacySettingsModalConnected />);

    fireEvent.click(screen.getByRole("switch", { name: SWITCH }));

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(consentChosen("granted"));
  });

  it("closes without changing the choice", () => {
    render(<PrivacySettingsModalConnected />);

    fireEvent.click(screen.getByRole("button", { name: "close" }));

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(closePrivacySettings());
  });

  it("is named by its translated title", () => {
    render(<PrivacySettingsModalConnected />);

    expect(
      screen.getByRole("dialog", { name: "observability.privacy.title" })
    ).toBeTruthy();
  });

  it("shows no error while the choice is saved", () => {
    render(<PrivacySettingsModalConnected />);

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says the choice could not be saved when the save failed", () => {
    observability = { ...observability, consentSaveFailed: true };

    render(<PrivacySettingsModalConnected />);

    expect(screen.getByRole("alert").textContent).toBe(
      "observability.privacy.saveFailed"
    );
  });

  it("opens the data list in the browser", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<PrivacySettingsModalConnected />);

    fireEvent.click(
      screen.getByRole("link", { name: "observability.whatIsCollected" })
    );

    expect(open).toHaveBeenCalledExactlyOnceWith(
      config.urls.diagnosticsData,
      "_blank"
    );
  });
});
