// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { themeVars } from "@epicgames/eds-react";
import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { KeyboardEvent, ReactNode } from "react";

const dispatch = vi.fn(() => ({ unwrap: () => Promise.resolve() }));
const loreBranchCreate = vi.fn((args: unknown) => ({
  type: "lore/branchCreate",
  payload: args,
}));
const comboBoxRenders = vi.hoisted(() => ({
  count: 0,
  lastProps: null as null | {
    ref?: { current: HTMLDivElement | null };
    virtualized?: boolean;
    menuProps?: {
      ref?: (menu: HTMLDivElement | null) => void;
      style?: { height?: string };
    };
    onInputChange?: (value: string) => void;
    onKeyDownCapture?: (event: KeyboardEvent<HTMLDivElement>) => void;
    renderListItem?: (option: { label: string; value: string }) => ReactNode;
  },
}));
const branchesState = vi.hoisted(() => ({
  createBranchError: null as string | null,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatch,
  useAppSelector: (selector: (state: unknown) => unknown) =>
    selector({ branches: branchesState }),
}));

vi.mock("@renderer/state/actions/loreBranchCreate", () => ({
  loreBranchCreate: (args: unknown) => loreBranchCreate(args),
}));

vi.mock(
  "@renderer/state/selectors/lastLoadedRepositoryCombinedBranches",
  () => ({
    lastLoadedRepositoryBranchNamesSelector: () => ["main"],
  })
);

vi.mock(
  "@renderer/state/selectors/lastLoadedRepositoryCurrentBranchHasStagedFilesSelector",
  () => ({
    lastLoadedRepositoryCurrentBranchHasStagedFilesSelector: () => false,
  })
);

vi.mock(
  "@renderer/state/selectors/lastLoadedRepositorySelectedBranchSelector",
  () => ({
    lastLoadedRepositorySelectedBranchNameSelector: () => "main",
  })
);

vi.mock("@renderer/state/selectors/branchFilterSelector", () => ({
  branchFilterSelector: () => ({ local: true, remote: false, archived: false }),
}));

vi.mock("@renderer/state/selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositoryIdSelector: () => "repo-id",
  lastLoadedRepositoryRepositoryPathSelector: () => "/repos/test",
  lastLoadedRepositoryIsLocalOnlySelector: () => false,
}));

// Thin stand-ins so real react-hook-form drives the form; EDS internals
// (portals, theming) are irrelevant to validation.
vi.mock("@epicgames/eds-react", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  EDSProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Modal: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ModalHeader: () => null,
  ModalContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  ModalFooter: ({ submitButton }: { submitButton: ReactNode }) => (
    <>{submitButton}</>
  ),
  ComboBox: (props: NonNullable<typeof comboBoxRenders.lastProps>) => {
    comboBoxRenders.count++;
    comboBoxRenders.lastProps = props;
    return null;
  },
  Button: ({
    children,
    ...props
  }: {
    children: ReactNode;
    type?: "submit";
    form?: string;
    disabled?: boolean;
  }) => <button {...props}>{children}</button>,
  TextField: ({
    value,
    onChange,
    label,
    error,
  }: {
    value?: string;
    onChange?: (e: unknown) => void;
    label?: ReactNode;
    error?: string;
  }) => (
    <>
      <input
        aria-label={String(label)}
        value={value ?? ""}
        onChange={onChange}
      />
      {error ? <span role="alert">{error}</span> : null}
    </>
  ),
}));

const { NewBranchFormConnected } = await import("../NewBranchFormConnected");

const renderForm = () =>
  render(
    <MemoryRouter>
      <NewBranchFormConnected />
    </MemoryRouter>
  );

const typeBranchName = (value: string) =>
  fireEvent.change(
    screen.getByLabelText("branches.dialog.selector.branchName"),
    {
      target: { value },
    }
  );

const createButton = () =>
  screen.getByRole("button", { name: "branches.dialog.button.create" });

const menuHeight = () => comboBoxRenders.lastProps!.menuProps?.style?.height;

describe("NewBranchFormConnected validation", () => {
  beforeEach(() => {
    dispatch.mockClear();
    loreBranchCreate.mockClear();
    branchesState.createBranchError = null;
  });

  it("clears a create error when the branch name changes", () => {
    branchesState.createBranchError = "boom";
    renderForm();
    dispatch.mockClear();

    typeBranchName("aq-feature");

    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ payload: null })
    );
  });

  it("accepts a name with an interior slash", () => {
    renderForm();
    typeBranchName("aq/feature");
    expect(screen.queryByRole("alert")).toBeNull();
    expect((createButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it("accepts a valid name", () => {
    renderForm();
    typeBranchName("feature-fix");
    expect(screen.queryByRole("alert")).toBeNull();
    expect((createButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it.each([
    ["bad name", "branches.dialog.error.invalidCharacters"],
    ["aq/feature/", "branches.dialog.error.invalidSlash"],
    ["branch😀", "branches.dialog.error.unsupportedCharacters"],
  ])("shows an error and disables Create for %j", (name, errorKey) => {
    renderForm();
    typeBranchName(name);
    expect(screen.getByRole("alert").textContent).toBe(errorKey);
    expect((createButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it("does not create a branch when an invalid name is submitted", async () => {
    const { container } = renderForm();
    typeBranchName("bad name");
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    expect(loreBranchCreate).not.toHaveBeenCalled();
  });

  it("does not re-render the base-branch ComboBox while typing", () => {
    renderForm();
    const rendersAfterMount = comboBoxRenders.count;
    expect(rendersAfterMount).toBeGreaterThan(0);

    for (const value of ["a", "aq", "aq-", "aq-f", "aq-fi"]) {
      typeBranchName(value);
    }

    expect(comboBoxRenders.count).toBe(rendersAfterMount);
    expect((createButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it("creates a branch when a valid name is submitted", async () => {
    const { container } = renderForm();
    typeBranchName("aq-feature");
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    expect(loreBranchCreate).toHaveBeenCalledWith(
      expect.objectContaining({ branch: "aq-feature" })
    );
  });

  it("virtualizes the base-branch menu and sizes it to the matching branches", () => {
    renderForm();
    const props = comboBoxRenders.lastProps!;
    expect(props.virtualized).toBe(true);
    expect(props.menuProps?.style?.height).toMatch(/^min\(calc\(1 \* /);

    act(() => props.onInputChange?.("zzz"));
    expect(comboBoxRenders.lastProps!.menuProps?.style?.height).toMatch(
      /^min\(calc\(0 \* /
    );
  });

  it("sizes a menu row by its padding and content", () => {
    renderForm();

    expect(menuHeight()).toContain(
      `1 * calc(2 * ${themeVars.selection.paddingTopBottom.child.xlNext} + ${themeVars.selection.adornmentNext})`
    );
  });

  it("ends a long name in an ellipsis and shows it in full on hover", () => {
    renderForm();
    const longName = `feature/${"very-long-".repeat(12)}name`;

    render(
      comboBoxRenders.lastProps!.renderListItem?.({
        label: longName,
        value: longName,
      })
    );

    expect(screen.getByTitle(longName).getAttribute("style")).toBe(
      "display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-block-start: 0;"
    );
  });

  it("drops a search that EDS ended without reporting it", () => {
    renderForm();
    const { ref, menuProps, onInputChange } = comboBoxRenders.lastProps!;
    act(() => onInputChange?.("zzz"));
    expect(menuHeight()).toMatch(/^min\(calc\(0 \* /);

    const comboBox = document.createElement("div");
    comboBox.innerHTML = '<input value="main" />';
    ref!.current = comboBox;
    act(() => menuProps?.ref?.(document.createElement("div")));

    expect(menuHeight()).toMatch(/^min\(calc\(1 \* /);
  });

  it("stops Up on the first row from wrapping to the last row", () => {
    renderForm();
    const { menuProps, onKeyDownCapture } = comboBoxRenders.lastProps!;
    const menu = document.createElement("div");
    menu.innerHTML = '<div data-focus="true" data-index="0"></div>';
    menuProps?.ref?.(menu);
    const up = {
      key: "ArrowUp",
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };

    onKeyDownCapture?.(up as unknown as KeyboardEvent<HTMLDivElement>);

    expect(up.stopPropagation).toHaveBeenCalled();
  });
});
