// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18n from "@renderer/utils/i18n";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { SyncButtonConnected } from "../SyncButtonConnected";

beforeAll(() => {
  // jsdom lacks CSS.escape (react-aria, EDS Menu) and ResizeObserver (EDS
  // Tooltip); both run on mount.
  if (typeof globalThis.CSS === "undefined") {
    (globalThis as { CSS?: { escape: (s: string) => string } }).CSS = {
      escape: (s: string) => s,
    };
  } else if (typeof globalThis.CSS.escape !== "function") {
    globalThis.CSS.escape = (s: string) => s;
  }
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof ResizeObserver;
  }
});

const dispatchMock = vi.fn((action: unknown) => action);
const fakeState = { revisions: { isSyncing: false } };

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatchMock,
  useAppSelector: (selector: (s: typeof fakeState) => unknown) =>
    selector(fakeState),
}));

const selectorValues: Record<string, unknown> = {};
vi.mock(
  "@renderer/state/selectors/lastLoadedRepositoryHasConflictsSelector",
  () => ({
    lastLoadedRepositoryHasConflictsSelector: () => selectorValues.hasConflicts,
  })
);
vi.mock("@renderer/state/selectors/lastLoadedRepositorySelector", () => ({
  currentRepositoryIsScanInProgressSelector: () =>
    selectorValues.isScanInProgress,
  lastLoadedRepositoryIdSelector: () => selectorValues.repositoryId,
  lastLoadedRepositoryIsLocalOnlySelector: () => selectorValues.isLocalOnly,
  lastLoadedRepositoryRepositoryPathSelector: () =>
    selectorValues.repositoryPath,
}));

vi.mock("@renderer/state/actions/confirmationDialog", () => ({
  confirmationDialog: (args: unknown) => ({
    type: "confirmationDialog",
    args,
  }),
  ConfirmationDialogResponse: { CONFIRM: "confirm", CANCEL: "cancel" },
}));
vi.mock("@renderer/state/actions/loreRevisionSync", () => ({
  loreRevisionSync: (args: unknown) => ({ type: "loreRevisionSync", args }),
}));

// The real dialog is a whole Redux-connected feature; this file only cares
// that the dropdown opens/closes it, not what's inside.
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

function renderButton() {
  return render(
    <I18nextProvider i18n={i18n}>
      <SyncButtonConnected />
    </I18nextProvider>
  );
}

// EDSProvider lazy-loads react-aria's I18nProvider under Suspense, so the
// trigger is only in the DOM after a tick.
const openMenu = async () => {
  fireEvent.click(
    await screen.findByRole("button", { name: "sync-button-menu-trigger" })
  );
  return screen.findByRole("menu");
};

beforeEach(() => {
  dispatchMock.mockClear();
  dispatchMock.mockImplementation((action: unknown) => action);
  fakeState.revisions.isSyncing = false;
  selectorValues.hasConflicts = false;
  selectorValues.isScanInProgress = false;
  selectorValues.repositoryId = "repo-1";
  selectorValues.isLocalOnly = false;
  selectorValues.repositoryPath = "/repos/fortnite";
  repositoryViewModalProps.isOpen = undefined;
  repositoryViewModalProps.onClose = undefined;
});

describe("SyncButtonConnected", () => {
  it("opens the repository view switch dialog from the dropdown", async () => {
    renderButton();

    const menu = await openMenu();
    fireEvent.click(within(menu).getByText(i18n.t("viewPill.editView")));

    expect(repositoryViewModalProps.isOpen).toBe(true);
  });

  it("closes the switch dialog via its own onClose", async () => {
    renderButton();

    const menu = await openMenu();
    fireEvent.click(within(menu).getByText(i18n.t("viewPill.editView")));
    expect(repositoryViewModalProps.isOpen).toBe(true);

    act(() => {
      repositoryViewModalProps.onClose?.();
    });

    expect(repositoryViewModalProps.isOpen).toBe(false);
  });

  it("disables the whole dropdown, including Edit repository view, on a local-only repo", async () => {
    selectorValues.isLocalOnly = true;
    renderButton();

    // Local-only repos reach the dialog via ViewPillConnected instead; the
    // trigger itself is unreachable here, same as Force sync.
    const trigger = await screen.findByRole("button", {
      name: "sync-button-menu-trigger",
    });
    expect(trigger.hasAttribute("disabled")).toBe(true);
  });
});
