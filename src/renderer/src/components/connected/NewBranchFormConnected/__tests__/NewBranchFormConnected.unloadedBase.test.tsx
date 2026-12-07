// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { setCreateBranchError } from "@renderer/state/slices/branchesSlice";
import { fireEvent, render, screen } from "@testing-library/react";
import { act, useSyncExternalStore } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Option } from "@epicgames/eds-react";
import type { ReactNode } from "react";

// Minimal reactive store so a dispatched setCreateBranchError re-renders the
// form and the message can be asserted in the DOM.
type FakeState = { branches: { createBranchError: string | null } };
let state: FakeState;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const notifyListeners = () => listeners.forEach((listener) => listener());

// Stands in for the memoized branch-names selector: identity is stable until a
// test swaps the list in, mimicking the list arriving from Lore.
let branchList: string[];
const loadBranches = (branches: string[]) => {
  branchList = branches;
  act(() => notifyListeners());
};

let createRejection: Error | null;

const dispatch = vi.fn((action: { type: string; payload?: unknown }) => {
  if (setCreateBranchError.match(action)) {
    state = { branches: { createBranchError: action.payload } };
    notifyListeners();
  }
  return {
    unwrap: () =>
      createRejection ? Promise.reject(createRejection) : Promise.resolve(),
  };
});
const loreBranchCreate = vi.fn((args: unknown) => ({
  type: "lore/branchCreate",
  payload: args,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key} ${JSON.stringify(options)}` : key,
  }),
}));

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatch,
  useAppSelector: (selector: (state: FakeState) => unknown) =>
    useSyncExternalStore(subscribe, () => selector(state)),
}));

vi.mock("@renderer/state/actions/loreBranchCreate", () => ({
  loreBranchCreate: (args: unknown) => loreBranchCreate(args),
}));

vi.mock(
  "@renderer/state/selectors/lastLoadedRepositoryCombinedBranches",
  () => ({
    lastLoadedRepositoryBranchNamesSelector: () => branchList,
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

vi.mock("@epicgames/eds-react", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  EDSProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  Modal: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  ModalHeader: () => null,
  ModalContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  ModalFooter: ({ submitButton }: { submitButton: ReactNode }) => (
    <>{submitButton}</>
  ),
  ComboBox: ({
    value,
    onChange,
    label,
  }: {
    value?: Option<string>;
    onChange?: (option: Option<string>) => void;
    label?: ReactNode;
  }) => (
    <input
      aria-label={String(label)}
      value={value?.value ?? ""}
      onChange={(event) =>
        onChange?.({ label: event.target.value, value: event.target.value })
      }
    />
  ),
  Text: ({ children }: { children: ReactNode }) => (
    <p role="status">{children}</p>
  ),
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
  }: {
    value?: string;
    onChange?: (e: unknown) => void;
    label?: ReactNode;
  }) => (
    <input aria-label={String(label)} value={value ?? ""} onChange={onChange} />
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
    { target: { value } }
  );

const selectBaseBranch = (value: string) =>
  fireEvent.change(
    screen.getByLabelText("branches.dialog.selector.parentBranch.label"),
    { target: { value } }
  );

const createButton = () =>
  screen.getByRole("button", {
    name: "branches.dialog.button.create",
  }) as HTMLButtonElement;

const submitForm = async (container: HTMLElement) => {
  await act(async () => {
    fireEvent.submit(container.querySelector("form")!);
  });
};

describe("NewBranchFormConnected with a base branch that isn't loaded", () => {
  beforeEach(() => {
    state = { branches: { createBranchError: null } };
    branchList = [];
    createRejection = null;
    dispatch.mockClear();
    loreBranchCreate.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("shows an error and does not create the branch", async () => {
    const { container } = renderForm();
    typeBranchName("aq-feature");

    await submitForm(container);

    expect(loreBranchCreate).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe(
      'branches.dialog.error.baseBranchNotLoaded {"name":"main"}'
    );
  });

  it("clears the error and re-enables Create once the base branch loads", async () => {
    const { container } = renderForm();
    typeBranchName("aq-feature");
    await submitForm(container);
    expect(screen.getByRole("status")).toBeTruthy();
    expect(createButton().disabled).toBe(true);

    loadBranches(["main"]);

    expect(screen.queryByRole("status")).toBeNull();
    expect(createButton().disabled).toBe(false);

    await submitForm(container);

    expect(loreBranchCreate).toHaveBeenCalledWith(
      expect.objectContaining({ branch: "aq-feature" })
    );
  });

  it("leaves an unrelated create error in place when the branch list updates", async () => {
    branchList = ["main"];
    createRejection = new Error("create failed");
    const { container } = renderForm();
    typeBranchName("aq-feature");
    await submitForm(container);
    expect(screen.getByRole("status").textContent).toBe("create failed");

    loadBranches(["main", "dev"]);

    expect(screen.getByRole("status").textContent).toBe("create failed");
  });

  it("replaces the raw local-modifications error with the translated message", async () => {
    branchList = ["main", "race-test"];
    createRejection = new Error(
      "Local modifications prevent synchronization at lore-revision/src/fs/realize.rs:1016:47 - Failed to synchronize state during branch switch"
    );
    const { container } = renderForm();
    selectBaseBranch("race-test");
    typeBranchName("aq-feature");
    await submitForm(container);

    expect(screen.getByRole("status").textContent).toBe(
      "branches.dialog.error.localModifications"
    );
  });

  it("clears a create error and re-enables Create when the parent changes", async () => {
    branchList = ["main", "race-test"];
    createRejection = new Error("create failed");
    const { container } = renderForm();
    selectBaseBranch("race-test");
    typeBranchName("aq-feature");
    await submitForm(container);
    expect(screen.getByRole("status").textContent).toBe("create failed");
    expect(createButton().disabled).toBe(true);

    act(() => selectBaseBranch("main"));

    expect(screen.queryByRole("status")).toBeNull();
    expect(createButton().disabled).toBe(false);
  });

  it("clears a create error when the name changes", async () => {
    branchList = ["main"];
    createRejection = new Error("create failed");
    const { container } = renderForm();
    typeBranchName("aq-feature");
    await submitForm(container);
    expect(screen.getByRole("status").textContent).toBe("create failed");

    act(() => typeBranchName("aq-feature-2"));

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("leaves a create error that replaced the unloaded-base error in place", async () => {
    branchList = ["dev"];
    const { container } = renderForm();
    typeBranchName("aq-feature");
    await submitForm(container);
    expect(screen.getByRole("status").textContent).toBe(
      'branches.dialog.error.baseBranchNotLoaded {"name":"main"}'
    );

    selectBaseBranch("dev");
    createRejection = new Error("create failed");
    await submitForm(container);
    expect(screen.getByRole("status").textContent).toBe("create failed");

    loadBranches(["dev", "main"]);

    expect(screen.getByRole("status").textContent).toBe("create failed");
  });
});
