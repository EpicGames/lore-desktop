// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import {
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
    onOpenChange,
    "aria-label": ariaLabel,
  }: {
    children: ReactNode;
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
    "aria-label"?: string;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={ariaLabel}>
        <button onClick={() => onOpenChange(false)}>dismiss</button>
        {children}
      </div>
    ) : null,
  ModalHeader: () => null,
  ModalContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  ModalFooter: ({
    closeButton,
    submitButton,
  }: {
    closeButton: ReactNode;
    submitButton: ReactNode;
  }) => (
    <>
      {closeButton}
      {submitButton}
    </>
  ),
  Text: ({ children }: { children: ReactNode }) => <p>{children}</p>,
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
    variant,
    autoFocus,
  }: {
    children: ReactNode;
    onClick?: () => void;
    variant?: string;
    autoFocus?: boolean;
  }) => (
    <button
      onClick={onClick}
      data-variant={variant}
      data-autofocus={autoFocus ? "true" : undefined}
    >
      {children}
    </button>
  ),
}));

const { ConsentDialogConnected } = await import("../ConsentDialogConnected");

const GRANT = "observability.consent.grant";
const DENY = "observability.consent.deny";

describe("ConsentDialogConnected", () => {
  beforeEach(() => {
    observability = {
      ...initialStateValue,
      remote: true,
      consentDialogOpen: true,
    };
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    dispatch.mockReset();
  });

  describe("not remote", () => {
    it("renders nothing even when the dialog is flagged open", () => {
      observability = { ...observability, remote: false };

      const { container } = render(<ConsentDialogConnected />);

      expect(container.innerHTML).toBe("");
    });
  });

  it("renders nothing when the dialog is closed", () => {
    observability = { ...observability, consentDialogOpen: false };

    const { container } = render(<ConsentDialogConnected />);

    expect(container.innerHTML).toBe("");
  });

  it("offers both answers and the data list, with no default", () => {
    render(<ConsentDialogConnected />);

    const grant = screen.getByRole("button", { name: GRANT });
    const deny = screen.getByRole("button", { name: DENY });
    expect(
      screen.getByRole("link", { name: "observability.whatIsCollected" })
    ).toBeTruthy();
    expect(grant.dataset.variant).toBe(deny.dataset.variant);
    expect(grant.dataset.variant).not.toBe("cta");
    expect(grant.dataset.autofocus).toBeUndefined();
    expect(deny.dataset.autofocus).toBeUndefined();
    expect(document.activeElement).not.toBe(grant);
    expect(document.activeElement).not.toBe(deny);
  });

  it("is named by its translated title", () => {
    render(<ConsentDialogConnected />);

    expect(
      screen.getByRole("dialog", { name: "observability.consent.title" })
    ).toBeTruthy();
  });

  it("grants on Share diagnostics", () => {
    render(<ConsentDialogConnected />);

    fireEvent.click(screen.getByRole("button", { name: GRANT }));

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(consentChosen("granted"));
  });

  it("denies on Don't share", () => {
    render(<ConsentDialogConnected />);

    fireEvent.click(screen.getByRole("button", { name: DENY }));

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(consentChosen("denied"));
  });

  it("denies when dismissed", () => {
    render(<ConsentDialogConnected />);

    fireEvent.click(screen.getByRole("button", { name: "dismiss" }));

    expect(dispatch).toHaveBeenCalledExactlyOnceWith(consentChosen("denied"));
  });

  it("opens the data list in the browser", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<ConsentDialogConnected />);

    fireEvent.click(
      screen.getByRole("link", { name: "observability.whatIsCollected" })
    );

    expect(open).toHaveBeenCalledExactlyOnceWith(
      config.urls.diagnosticsData,
      "_blank"
    );
    expect(dispatch).not.toHaveBeenCalled();
  });
});
