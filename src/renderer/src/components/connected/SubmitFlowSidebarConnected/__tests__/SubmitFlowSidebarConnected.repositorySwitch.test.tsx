// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The router keeps the sidebar mounted when only :repositoryId changes, so a
// commit that settles after a switch must not touch the next repository's form.
//
// @vitest-environment jsdom

import { configureStore, createAsyncThunk } from "@reduxjs/toolkit";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import revisionsReducer from "@renderer/state/slices/revisionsSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { UnknownAction } from "@reduxjs/toolkit";
import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { ReactNode } from "react";

const commitControl = vi.hoisted(() => ({ resolve: () => {} }));

vi.mock("@renderer/state/store", () => ({
  history: { block: () => () => {} },
}));

vi.mock("@renderer/state/actions/loreRevisionCommit", () => ({
  loreRevisionCommit: createAsyncThunk(
    "lore/revisionCommit",
    (_args: {
      repositoryPath: string;
      repositoryId: string;
      message: string;
      showProgress?: boolean;
    }) =>
      new Promise<void>((resolve) => {
        commitControl.resolve = resolve;
      })
  ),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/components/connected/SubmitFlowStatusConnected", () => ({
  SubmitFlowStatusConnected: () => null,
}));

vi.mock("@renderer/components/connected/CancelFlowButtonConnected", () => ({
  CancelFlowButtonConnected: () => null,
}));

vi.mock("@renderer/components/connected/BackToFileBrowserConnected", () => ({
  BackToFileBrowserConnected: () => null,
}));

vi.mock("@renderer/components/connected/SubmitFlowFilesTreeConnected", () => ({
  SubmitFlowFilesTreeConnected: () => null,
}));

vi.mock("@renderer/components/connected/SubmitFlowHeaderMenuConnected", () => ({
  SubmitFlowHeaderMenuConnected: () => null,
}));

vi.mock("@epicgames/eds-react", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  TextField: ({
    value,
    onChange,
    onBlur,
    label,
  }: {
    value?: string;
    onChange?: (e: unknown) => void;
    onBlur?: () => void;
    label?: ReactNode;
  }) => (
    <input
      aria-label={String(label)}
      value={value ?? ""}
      onChange={onChange}
      onBlur={onBlur}
    />
  ),
}));

vi.mock("redux-first-history", () => ({
  push: (url: string) => ({
    type: "@@router/CALL_HISTORY_METHOD",
    payload: { method: "push", args: [url] },
  }),
}));

const { SubmitFlowSidebarConnected } =
  await import("../SubmitFlowSidebarConnected");

const statusRead = (id: string) =>
  loreLoadRepository.fulfilled(
    {
      id,
      repositoryPath: `/repos/${id}`,
      repositoryName: id,
      statusRevision: {
        repository: id,
        branch: "b1",
        branchName: "main",
        revision: "rev-1",
        revisionNumber: 1,
        revisionLocal: "rev-1",
        revisionLocalNumber: 1,
      },
      statusFiles: [
        {
          path: "src/a.ts",
          size: 10,
          action: 2,
          type: 1,
          flagStaged: 1,
          flagMerged: 0,
          flagConflict: 0,
          flagConflictUnresolved: 0,
          flagConflictAutomerged: 0,
          flagConflictMine: 0,
          flagConflictTheirs: 0,
          flagDirty: 1,
          fromPath: "",
        },
      ],
      ignoredPaths: [],
      orgName: null,
      serverUrl: null,
    } as unknown as SliceRepository,
    "req",
    { path: `/repos/${id}` }
  );

const setPathname = (pathname: string) => ({
  type: "test/setPathname",
  payload: pathname,
});

const routerReducer = (
  state = { location: { pathname: "/repository/repo-a/submit-flow/files" } },
  action: UnknownAction
) =>
  action.type === "test/setPathname"
    ? { location: { pathname: action.payload as string } }
    : state;

const makeStore = () =>
  configureStore({
    reducer: {
      repositories: repositoriesReducer,
      submitFlow: submitFlowReducer,
      revisions: revisionsReducer,
      router: routerReducer,
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

const summaryInput = () => screen.getByLabelText("summary") as HTMLInputElement;

describe("SubmitFlowSidebarConnected repository switch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the next repository's typed message when the previous repository's commit succeeds", async () => {
    const store = makeStore();
    act(() => {
      store.dispatch(statusRead("repo-a"));
    });
    const { container } = render(
      <Provider store={store}>
        <SubmitFlowSidebarConnected />
      </Provider>
    );

    fireEvent.change(summaryInput(), { target: { value: "message for A" } });
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
      await vi.runAllTimersAsync();
    });
    expect(store.getState().revisions.committingRepositoryId).toBe("repo-a");

    act(() => {
      store.dispatch(statusRead("repo-b"));
      store.dispatch(setPathname("/repository/repo-b/submit-flow/files"));
    });
    fireEvent.change(summaryInput(), { target: { value: "message for B" } });

    await act(async () => {
      commitControl.resolve();
      await vi.runAllTimersAsync();
    });

    expect(store.getState().revisions.isCommitting).toBe(false);
    expect(summaryInput().value).toBe("message for B");
    expect(store.getState().submitFlow.commitDraft["repo-b"]).toEqual({
      summary: "message for B",
      description: "",
    });
  });
});
