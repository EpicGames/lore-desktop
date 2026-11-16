// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import appI18n from "@renderer/utils/i18n";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RepositoryViewField } from "../RepositoryViewField";

import type { RepositoryViewFieldProps } from "../RepositoryViewField";
import type { ReactElement } from "react";

const dispatchMock = vi.fn();
const openViewFileMock = vi.fn();

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatchMock,
}));

vi.mock("@renderer/state/actions/loreRemoteReadViewFile", () => ({
  loreRemoteReadViewFile: (args: unknown) => ({
    type: "loreRemoteReadViewFile",
    args,
  }),
}));

const PIN = { repository: "repo-1", revision: "rev-1" };
const REMOTE_URL = "https://lore.example.com";

function renderField(overrides: Partial<RepositoryViewFieldProps> = {}) {
  const props: RepositoryViewFieldProps = {
    remoteUrl: REMOTE_URL,
    pin: PIN,
    readStatus: "ready",
    readError: undefined,
    namedViews: [],
    onRetryRead: vi.fn(),
    value: { kind: "everything" },
    onChange: vi.fn(),
    onChooseFolders: vi.fn(),
    ...overrides,
  };
  render(
    (
      <I18nextProvider i18n={appI18n}>
        <RepositoryViewField {...props} />
      </I18nextProvider>
    ) as ReactElement
  );
  return props;
}

beforeEach(() => {
  dispatchMock.mockReset();
  openViewFileMock.mockReset();
  window.api = {
    openViewFile: openViewFileMock,
  } as unknown as typeof window.api;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("RepositoryViewField", () => {
  it("lists Everything, named views, and Choose folders... in the dropdown", () => {
    renderField({
      namedViews: [
        { fileName: "frontend.view", nodeId: 1 },
        { fileName: "backend.view", nodeId: 2 },
      ],
    });

    expect(screen.getByText("Everything (no view)")).toBeTruthy();
  });

  it("calls onChooseFolders instead of changing value when Choose folders... is picked", async () => {
    const onChange = vi.fn();
    const onChooseFolders = vi.fn();
    renderField({ onChange, onChooseFolders });

    await act(async () => {
      fireEvent.mouseDown(
        screen.getByRole("combobox", { name: "Repository view" })
      );
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Choose folders..."));
    });

    expect(onChooseFolders).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("fetches a named view's rules on selection and reports them via onChange", async () => {
    dispatchMock.mockReturnValue({
      unwrap: () => Promise.resolve(["/frontend", "!/frontend/public"]),
    });
    const onChange = vi.fn();
    renderField({
      namedViews: [{ fileName: "frontend.view", nodeId: 7 }],
      onChange,
    });

    await act(async () => {
      fireEvent.mouseDown(
        screen.getByRole("combobox", { name: "Repository view" })
      );
    });
    await act(async () => {
      fireEvent.click(screen.getByText("frontend.view"));
    });

    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({
        kind: "namedView",
        fileName: "frontend.view",
        nodeId: 7,
        viewRules: ["/frontend", "!/frontend/public"],
      })
    );
    expect(dispatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "loreRemoteReadViewFile",
        args: expect.objectContaining({
          remoteUrl: REMOTE_URL,
          repository: PIN.repository,
          revision: PIN.revision,
          nodeId: 7,
        }),
      })
    );
  });

  it("shows an inline error and does not call onChange when a named view's rules use a reserved character", async () => {
    dispatchMock.mockReturnValue({
      unwrap: () => Promise.resolve(["frontend/*", "/backend"]),
    });
    const onChange = vi.fn();
    renderField({
      namedViews: [{ fileName: "frontend.view", nodeId: 7 }],
      onChange,
    });

    await act(async () => {
      fireEvent.mouseDown(
        screen.getByRole("combobox", { name: "Repository view" })
      );
    });
    await act(async () => {
      fireEvent.click(screen.getByText("frontend.view"));
    });

    await waitFor(() =>
      expect(
        screen.getByText(/This view file uses a pattern character/)
      ).toBeTruthy()
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows an inline error naming the file, without Lore's raw message, when a named view fails to load", async () => {
    dispatchMock.mockReturnValue({
      unwrap: () => Promise.reject(new Error("boom")),
    });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const onChange = vi.fn();
    renderField({
      namedViews: [{ fileName: "frontend.view", nodeId: 7 }],
      onChange,
    });

    await act(async () => {
      fireEvent.mouseDown(
        screen.getByRole("combobox", { name: "Repository view" })
      );
    });
    await act(async () => {
      fireEvent.click(screen.getByText("frontend.view"));
    });

    await waitFor(() =>
      expect(screen.getByText('Could not read "frontend.view".')).toBeTruthy()
    );
    expect(screen.queryByText(/boom/)).toBeNull();
    expect(consoleError).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("loads a file via window.api.openViewFile and reports it as a custom selection", async () => {
    openViewFileMock.mockResolvedValue({
      canceled: false,
      viewRules: ["/Engine", "!/Engine/Source"],
    });
    const onChange = vi.fn();
    renderField({ onChange });

    await act(async () => {
      fireEvent.click(screen.getByText("Load file..."));
    });

    expect(onChange).toHaveBeenCalledWith({
      kind: "custom",
      viewRules: ["/Engine", "!/Engine/Source"],
    });
  });

  it("shows an inline error and does not call onChange when a loaded file's rules use a reserved character", async () => {
    openViewFileMock.mockResolvedValue({
      canceled: false,
      viewRules: ["/Engine", "!Content/*"],
    });
    const onChange = vi.fn();
    renderField({ onChange });

    await act(async () => {
      fireEvent.click(screen.getByText("Load file..."));
    });

    await waitFor(() =>
      expect(
        screen.getByText(/This view file uses a pattern character/)
      ).toBeTruthy()
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it("loads a file with a '#' comment line without flagging it as unsafe", async () => {
    openViewFileMock.mockResolvedValue({
      canceled: false,
      viewRules: ["# excludes Tools/*", "/Engine", "!/Engine/Source"],
    });
    const onChange = vi.fn();
    renderField({ onChange });

    await act(async () => {
      fireEvent.click(screen.getByText("Load file..."));
    });

    expect(onChange).toHaveBeenCalledWith({
      kind: "custom",
      viewRules: ["# excludes Tools/*", "/Engine", "!/Engine/Source"],
    });
  });

  it("does nothing when the Load file... dialog is cancelled", async () => {
    openViewFileMock.mockResolvedValue({ canceled: true });
    const onChange = vi.fn();
    renderField({ onChange });

    await act(async () => {
      fireEvent.click(screen.getByText("Load file..."));
    });

    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows an inline error without calling onChange when the loaded file is rejected", async () => {
    openViewFileMock.mockResolvedValue({
      canceled: false,
      error: "File has 2001 rules, over the 2000 limit",
    });
    const onChange = vi.fn();
    renderField({ onChange });

    await act(async () => {
      fireEvent.click(screen.getByText("Load file..."));
    });

    expect(
      screen.getByText(/Could not read the file: File has 2001 rules/)
    ).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows the customView label with a rule count when value is custom", () => {
    renderField({ value: { kind: "custom", viewRules: ["/a", "/b", "/c"] } });

    expect(screen.getByText("Custom view: 3 rules")).toBeTruthy();
  });

  it("uses the singular form for exactly one rule", () => {
    renderField({ value: { kind: "custom", viewRules: ["/a"] } });

    expect(screen.getByText("Custom view: 1 rule")).toBeTruthy();
  });

  it("degrades to only Everything and disables the field while reading", () => {
    renderField({ readStatus: "reading", pin: undefined });

    expect(
      screen.queryByText("Choose folders...") ??
        screen.queryByText(/Custom view/)
    ).toBeNull();
  });

  it("shows the parent's notice in place of the hint", () => {
    renderField({
      notice: appI18n.t("clone.modal.repositoryView.namedViewUnavailable", {
        name: "art.view",
        revision: "main",
      }),
    });

    expect(
      screen.getByText(
        "art.view isn't available at main, so the view was reset to Everything."
      )
    ).toBeTruthy();
    expect(
      screen.queryByText(
        "Only folders and view files are fetched, no other files."
      )
    ).toBeNull();
  });

  // A reset notice is information, not an error: it must look like the hint
  // it replaces, not like the critical read error.
  it("renders the parent's notice in the hint's neutral colour, not the critical one", () => {
    const hintText = "Only folders and view files are fetched, no other files.";
    renderField();
    const hintClass = screen.getByText(hintText).className;
    cleanup();

    renderField({ readStatus: "failed", readError: "x", pin: undefined });
    const criticalClass = screen.getByText(
      /Could not read the repository's folders/
    ).className;
    cleanup();

    const notice = appI18n.t(
      "clone.modal.repositoryView.namedViewUnavailable",
      {
        name: "art.view",
        revision: "main",
      }
    );
    renderField({ notice });
    const noticeClass = screen.getByText(notice).className;

    expect(hintClass).not.toBe(criticalClass);
    expect(noticeClass).toBe(hintClass);
  });

  it("shows the read error with a Retry link when reading failed", async () => {
    const onRetryRead = vi.fn();
    renderField({
      readStatus: "failed",
      readError: "Connection refused",
      pin: undefined,
      onRetryRead,
    });

    expect(
      screen.getByText(
        /Could not read the repository's folders: Connection refused/
      )
    ).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByText("Retry"));
    });
    expect(onRetryRead).toHaveBeenCalledTimes(1);
  });
});
