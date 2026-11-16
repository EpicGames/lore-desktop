// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ViewPillConnected } from "../ViewPillConnected";

// Selector values are driven per-test; the component only reads them.
const selectorValues: Record<string, unknown> = {};

vi.mock("@renderer/state/hooks", () => ({
  useAppSelector: (selector: { _key?: string }) =>
    selectorValues[selector._key ?? ""],
}));

vi.mock("@renderer/state/selectors/lastLoadedRepositorySelector", () => {
  const tag = (key: string) => Object.assign(() => undefined, { _key: key });
  return {
    lastLoadedRepositoryHasActiveViewSelector: tag("hasActiveView"),
    lastLoadedRepositoryIsLocalOnlySelector: tag("isLocalOnly"),
  };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// The real dialog is a whole Redux-connected feature; this file only cares
// that the pill opens/closes it, not what's inside.
const repositoryViewModalProps: { isOpen?: boolean; onClose?: () => void } = {};
vi.mock("@renderer/components/connected/RepositoryViewModalConnected", () => ({
  RepositoryViewModalConnected: (props: {
    isOpen: boolean;
    onClose: () => void;
  }) => {
    repositoryViewModalProps.isOpen = props.isOpen;
    repositoryViewModalProps.onClose = props.onClose;
    return null;
  },
}));

beforeEach(() => {
  selectorValues.hasActiveView = false;
  selectorValues.isLocalOnly = false;
});

describe("ViewPillConnected", () => {
  it("renders nothing when there's no active view on a repo with a remote — Sync's dropdown covers it", () => {
    selectorValues.hasActiveView = false;
    selectorValues.isLocalOnly = false;

    const { container } = render(<ViewPillConnected />);

    expect(container.firstChild).toBeNull();
  });

  it("shows a plain Edit repository view button on a local-only repo with no active view, since Sync's dropdown is a dead end there", () => {
    selectorValues.hasActiveView = false;
    selectorValues.isLocalOnly = true;

    render(<ViewPillConnected />);

    expect(screen.getByText("viewPill.editView")).toBeTruthy();
    expect(screen.queryByText("viewPill.customView")).toBeNull();
    expect(screen.queryByText("viewPill.explanation")).toBeNull();
  });

  it("opens the switch dialog directly from that button, with no popover in between", () => {
    selectorValues.hasActiveView = false;
    selectorValues.isLocalOnly = true;

    render(<ViewPillConnected />);
    fireEvent.click(screen.getByText("viewPill.editView"));

    expect(repositoryViewModalProps.isOpen).toBe(true);
  });

  it("renders the pill when a view is active, regardless of isLocalOnly", () => {
    selectorValues.hasActiveView = true;

    render(<ViewPillConnected />);

    expect(screen.getByText("viewPill.customView")).toBeTruthy();
    expect(screen.queryByText("viewPill.explanation")).toBeNull();
  });

  it("opens the explanation popover on click and stays closed until clicked", () => {
    selectorValues.hasActiveView = true;

    render(<ViewPillConnected />);

    fireEvent.click(screen.getByRole("button"));

    expect(screen.getByText("viewPill.popoverTitle")).toBeTruthy();
    expect(screen.getByText("viewPill.explanation")).toBeTruthy();
    expect(screen.getByText("viewPill.notAChange")).toBeTruthy();
    expect(screen.getByText("viewPill.cannotStage")).toBeTruthy();
    expect(screen.getByText("viewPill.notLocked")).toBeTruthy();
  });

  // Popover reset across repository switches moved to the keyed remount
  // in RepositoryRouteLayout — see RepositoryRouteLayout.test.tsx.

  it("opens the switch dialog on Edit and closes the popover", () => {
    selectorValues.hasActiveView = true;

    render(<ViewPillConnected />);

    fireEvent.click(screen.getByRole("button", { name: "viewPill.ariaLabel" }));
    expect(screen.getByText("viewPill.editView")).toBeTruthy();

    fireEvent.click(screen.getByText("viewPill.editView"));

    expect(repositoryViewModalProps.isOpen).toBe(true);
    // The popover's own content un-mounts once closed.
    expect(screen.queryByText("viewPill.explanation")).toBeNull();
  });

  it("closes the switch dialog via its own onClose", () => {
    selectorValues.hasActiveView = true;

    render(<ViewPillConnected />);
    fireEvent.click(screen.getByRole("button", { name: "viewPill.ariaLabel" }));
    fireEvent.click(screen.getByText("viewPill.editView"));
    expect(repositoryViewModalProps.isOpen).toBe(true);

    act(() => {
      repositoryViewModalProps.onClose?.();
    });

    expect(repositoryViewModalProps.isOpen).toBe(false);
  });
});
