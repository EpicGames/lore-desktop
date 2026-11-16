// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT
//
// @vitest-environment jsdom

import { setFilesTreeFilters } from "@renderer/state/slices/filesTreeSlice";
import i18n from "@renderer/utils/i18n";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FilesTreeHeaderConnected } from "../FilesTreeHeaderConnected";

const selectorValues: Record<string, unknown> = {};
const dispatchMock = vi.fn();

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatchMock,
  useAppSelector: (selector: (state: unknown) => unknown) =>
    selector({ filesTree: { filters: selectorValues.filters } }),
}));

beforeEach(() => {
  selectorValues.filters = { onlyModifiedFiles: false, showOutOfView: false };
  dispatchMock.mockReset();
});

describe("FilesTreeHeaderConnected", () => {
  it("renders the Files title", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <FilesTreeHeaderConnected />
      </I18nextProvider>
    );

    expect(screen.getByText(i18n.t("filesTree.files"))).toBeTruthy();
  });

  it("shows the modified-files button unpressed by default", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <FilesTreeHeaderConnected />
      </I18nextProvider>
    );

    const button = screen.getByRole("button", {
      name: i18n.t("filesTree.filters.modified-files"),
    });
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("reflects onlyModifiedFiles: true from the filters slice", () => {
    selectorValues.filters = { onlyModifiedFiles: true, showOutOfView: false };

    render(
      <I18nextProvider i18n={i18n}>
        <FilesTreeHeaderConnected />
      </I18nextProvider>
    );

    const button = screen.getByRole("button", {
      name: i18n.t("filesTree.filters.modified-files"),
    });
    expect(button.getAttribute("aria-pressed")).toBe("true");
  });

  it("dispatches setFilesTreeFilters with onlyModifiedFiles flipped, keeping other filters", () => {
    selectorValues.filters = { onlyModifiedFiles: false, showOutOfView: true };

    render(
      <I18nextProvider i18n={i18n}>
        <FilesTreeHeaderConnected />
      </I18nextProvider>
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: i18n.t("filesTree.filters.modified-files"),
      })
    );

    expect(dispatchMock).toHaveBeenCalledWith(
      setFilesTreeFilters({ onlyModifiedFiles: true, showOutOfView: true })
    );
  });

  it("dispatches exactly once per click", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <FilesTreeHeaderConnected />
      </I18nextProvider>
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: i18n.t("filesTree.filters.modified-files"),
      })
    );

    expect(dispatchMock).toHaveBeenCalledTimes(1);
    expect(dispatchMock).toHaveBeenCalledWith(
      setFilesTreeFilters({ onlyModifiedFiles: true, showOutOfView: false })
    );
  });
});
