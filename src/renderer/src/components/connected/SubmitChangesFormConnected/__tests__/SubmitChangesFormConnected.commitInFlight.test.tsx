// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Leaving mid-commit: no prompt, draft kept for a failed-commit retry, and no
// post-commit redirect back to Revisions.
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

const commitControl = vi.hoisted(() => ({
  resolve: () => {},
  reject: (_error: Error) => {},
}));

const confirmationDialogMock = vi.hoisted(() => vi.fn());

let historyBlocker:
  | ((tx: { location: { pathname: string }; retry: () => void }) => void)
  | null = null;

vi.mock("@renderer/state/store", () => ({
  history: {
    block: (blocker: typeof historyBlocker) => {
      historyBlocker = blocker;
      return () => {
        historyBlocker = null;
      };
    },
  },
}));

// Same action type as the real thunk so submitFlowSlice's draft-clearing
// matcher still applies; the test controls when the commit settles.
vi.mock("@renderer/state/actions/loreRevisionCommit", () => ({
  loreRevisionCommit: createAsyncThunk(
    "lore/revisionCommit",
    (_args: {
      repositoryPath: string;
      repositoryId: string;
      message: string;
      showProgress?: boolean;
    }) =>
      new Promise<void>((resolve, reject) => {
        commitControl.resolve = resolve;
        commitControl.reject = reject;
      })
  ),
}));

vi.mock("@renderer/state/actions/confirmationDialog", () => ({
  ConfirmationDialogResponse: { CONFIRM: "confirm", CANCEL: "cancel" },
  confirmationDialog: (params: unknown) => () => {
    confirmationDialogMock(params);
    const result = Promise.resolve({ response: "confirm" });
    return Object.assign(result, {
      unwrap: () => Promise.resolve({ response: "confirm" }),
    });
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("../../CancelFlowButtonConnected", () => ({
  CancelFlowButtonConnected: () => null,
}));

vi.mock("../../SubmitFlowStatusConnected", () => ({
  SubmitFlowStatusConnected: () => null,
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

const { SubmitChangesFormConnected } =
  await import("../SubmitChangesFormConnected");

const REPO_PATH = "/repos/commit-in-flight";
const REPO_ID = "repo-commit-in-flight";
const SUBMIT_PATH = `/repository/${REPO_ID}/submit-flow/files`;
const OUTSIDE_PATH = `/repository/${REPO_ID}/branches`;
const REVISIONS_PATH = `/repository/${REPO_ID}/revisions`;

const makeFile = (path: string) =>
  ({
    path,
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
  }) as unknown as SliceRepository["statusFiles"][number];

const statusReadFor = (id: string, repositoryPath: string) =>
  loreLoadRepository.fulfilled(
    {
      id,
      repositoryPath,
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
      statusFiles: [makeFile("src/a.ts")],
      ignoredPaths: [],
      orgName: null,
      serverUrl: null,
    } as unknown as SliceRepository,
    "req",
    { path: repositoryPath }
  );

const statusRead = statusReadFor(REPO_ID, REPO_PATH);

const setPathname = (pathname: string) => ({
  type: "test/setPathname",
  payload: pathname,
});

const routerReducer = (
  state = { location: { pathname: SUBMIT_PATH } },
  action: UnknownAction
) =>
  action.type === "test/setPathname"
    ? { location: { pathname: action.payload as string } }
    : state;

let recorded: UnknownAction[] = [];

const makeStore = () => {
  const store = configureStore({
    reducer: {
      repositories: repositoriesReducer,
      submitFlow: submitFlowReducer,
      revisions: revisionsReducer,
      router: routerReducer,
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }).concat(
        () => (next) => (action) => {
          recorded.push(action as UnknownAction);
          return next(action);
        }
      ),
  });
  act(() => {
    store.dispatch(statusRead);
  });
  return store;
};

const renderForm = (store: ReturnType<typeof makeStore>) =>
  render(
    <Provider store={store}>
      <SubmitChangesFormConnected />
    </Provider>
  );

const summaryInput = () => screen.getByLabelText("summary") as HTMLInputElement;
const descriptionInput = () =>
  screen.getByLabelText("description") as HTMLInputElement;

const actionsOfType = (type: string) => recorded.filter((a) => a.type === type);

const redirectsToRevisions = () =>
  actionsOfType("@@router/CALL_HISTORY_METHOD").filter(
    (a) => (a.payload as { args: string[] }).args[0] === REVISIONS_PATH
  );

const startCommit = async (
  container: HTMLElement,
  summary: string,
  description = ""
) => {
  fireEvent.change(summaryInput(), { target: { value: summary } });
  fireEvent.change(descriptionInput(), { target: { value: description } });
  await act(async () => {
    fireEvent.submit(container.querySelector("form")!);
    await vi.runAllTimersAsync();
  });
};

// Mirrors history.block: the router only updates its location once the
// blocker lets the transition through via retry().
const navigateAway = async (
  store: ReturnType<typeof makeStore>,
  pathname = OUTSIDE_PATH
) => {
  const retry = vi.fn(() => {
    store.dispatch(setPathname(pathname));
  });
  expect(historyBlocker).not.toBeNull();
  await act(async () => {
    historyBlocker!({ location: { pathname }, retry });
    await vi.runAllTimersAsync();
  });
  return retry;
};

const settleCommit = async (outcome: "resolve" | "reject") => {
  await act(async () => {
    if (outcome === "resolve") {
      commitControl.resolve();
    } else {
      commitControl.reject(new Error("commit failed"));
    }
    await vi.runAllTimersAsync();
  });
};

describe("SubmitChangesFormConnected leaving while a commit is in flight", () => {
  beforeEach(() => {
    recorded = [];
    historyBlocker = null;
    confirmationDialogMock.mockClear();
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("navigates away without a prompt and keeps the draft and staging", async () => {
    const store = makeStore();
    const { container } = renderForm(store);
    await startCommit(container, "in flight");
    expect(store.getState().revisions.isCommitting).toBe(true);
    recorded = [];

    const retry = await navigateAway(store);

    expect(retry).toHaveBeenCalledTimes(1);
    expect(confirmationDialogMock).not.toHaveBeenCalled();
    expect(actionsOfType("submitFlow/clearCommitDraft")).toHaveLength(0);
    expect(actionsOfType("submitFlow/clearOptimisticStaging")).toHaveLength(0);
    expect(store.getState().submitFlow.commitDraft[REPO_ID]).toEqual({
      summary: "in flight",
      description: "",
    });
  });

  it("still prompts when no commit is in flight", async () => {
    const store = makeStore();
    renderForm(store);

    await navigateAway(store);

    expect(confirmationDialogMock).toHaveBeenCalledTimes(1);
  });

  it("restores the message on return when the commit fails after leaving", async () => {
    const store = makeStore();
    const { container, unmount } = renderForm(store);
    await startCommit(container, "retry me", "with details");

    await navigateAway(store);
    unmount();
    await settleCommit("reject");

    expect(store.getState().revisions.isCommitting).toBe(false);
    expect(store.getState().submitFlow.commitDraft[REPO_ID]).toEqual({
      summary: "retry me",
      description: "with details",
    });

    act(() => {
      store.dispatch(setPathname(SUBMIT_PATH));
    });
    renderForm(store);

    expect(summaryInput().value).toBe("retry me");
    expect(descriptionInput().value).toBe("with details");
  });

  it("does not redirect to Revisions when the commit succeeds after leaving", async () => {
    const store = makeStore();
    const { container, unmount } = renderForm(store);
    await startCommit(container, "done elsewhere");

    await navigateAway(store);
    unmount();
    recorded = [];
    await settleCommit("resolve");

    expect(redirectsToRevisions()).toHaveLength(0);
    expect(store.getState().router.location.pathname).toBe(OUTSIDE_PATH);
    expect(store.getState().submitFlow.commitDraft[REPO_ID]).toBeUndefined();
  });

  it("still prompts when leaving another repository while this one commits", async () => {
    const store = makeStore();
    const { container, unmount } = renderForm(store);
    await startCommit(container, "committing in A");
    unmount();

    act(() => {
      store.dispatch(statusReadFor("other-repo", "/repos/other-repo"));
      store.dispatch(setPathname("/repository/other-repo/submit-flow/files"));
    });
    renderForm(store);
    expect(store.getState().revisions.isCommitting).toBe(true);
    recorded = [];

    await navigateAway(store, "/repository/other-repo/branches");

    expect(confirmationDialogMock).toHaveBeenCalledTimes(1);
  });

  it("does not redirect when the commit succeeds while in another repository's submit flow", async () => {
    const otherSubmitPath = "/repository/other-repo/submit-flow/files";
    const store = makeStore();
    const { container, unmount } = renderForm(store);
    await startCommit(container, "switched repos");

    await navigateAway(store, otherSubmitPath);
    unmount();
    recorded = [];
    await settleCommit("resolve");

    expect(redirectsToRevisions()).toHaveLength(0);
    expect(actionsOfType("@@router/CALL_HISTORY_METHOD")).toHaveLength(0);
    expect(store.getState().router.location.pathname).toBe(otherSubmitPath);
  });

  it("redirects to Revisions when the commit succeeds while still in the submit flow", async () => {
    const store = makeStore();
    const { container } = renderForm(store);
    await startCommit(container, "stayed");
    recorded = [];

    await settleCommit("resolve");

    expect(redirectsToRevisions()).toHaveLength(1);
  });
});
