// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// LoginPage is the only thing that can turn a relaunch into a repository read.
// It used to skip that read when the path matched the persisted repo, leaving
// the UI painted from the previous session and no FS watcher running.
//
// @vitest-environment jsdom

import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ReactNode } from "react";

const REPO_PATH = "/repo";

const persisted = vi.hoisted(() => ({
  repositoryPath: "/repo" as string | undefined,
  repositoryId: "repo-1" as string | undefined,
  branchName: "main" as string | undefined,
}));

const dispatched = vi.hoisted(() => ({ actions: [] as { type: string }[] }));

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => (action: { type: string }) => {
    dispatched.actions.push(action);
    return action;
  },
  useAppSelector: (selector: (s: unknown) => unknown) => selector(undefined),
}));

vi.mock("@renderer/state/selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositoryIdSelector: () => persisted.repositoryId,
  lastLoadedRepositoryRepositoryPathSelector: () => persisted.repositoryPath,
  lastLoadedRepositoryBranchNameSelector: () => persisted.branchName,
}));

vi.mock("@renderer/state/actions/loreLoadRepository", () => ({
  loreLoadRepository: vi.fn((arg) => ({ type: "lore/loadRepository", arg })),
  openRepositoryOperation: vi.fn(() => "op-test"),
}));

vi.mock("redux-first-history", () => ({
  push: vi.fn((to) => ({ type: "push", to })),
  replace: vi.fn((to) => ({ type: "replace", to })),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/layouts/CenteredContentLayout", () => ({
  CenteredContentLayout: ({ children }: { children?: ReactNode }) =>
    children ?? null,
}));

// Spread the real module: theme/styles reads themeVars at import time.
vi.mock("@epicgames/eds-react", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ProgressIndicator: () => null,
}));

vi.mock("@renderer/utils/runtimeSettings", () => ({
  runtimeSettings: Promise.resolve({ token: "tok" }),
}));

const { loreLoadRepository } =
  await import("@renderer/state/actions/loreLoadRepository");
const { LoginPage } = await import("../LoginPage");

function stubRepositoryPath(path: string, isValidRepositoryPath = true) {
  (window as unknown as { api: unknown }).api = {
    getRepositoryPath: vi.fn(async () => ({ path, isValidRepositoryPath })),
  };
}

async function renderLoginPage() {
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(<LoginPage />);
  });
  return result;
}

beforeEach(() => {
  vi.clearAllMocks();
  dispatched.actions = [];
  persisted.repositoryPath = REPO_PATH;
  persisted.repositoryId = "repo-1";
  persisted.branchName = "main";
});

describe("LoginPage — relaunch of the persisted repository", () => {
  it("reads the repository even though the CLI path matches the persisted one", async () => {
    stubRepositoryPath(REPO_PATH);

    await renderLoginPage();

    expect(loreLoadRepository).toHaveBeenCalledWith({
      path: REPO_PATH,
      authToken: "tok",
      background: true,
      allowInteractiveLogin: true,
      operation: expect.any(String),
    });
  });

  it("still navigates straight to the cached branch, so the read costs no paint", async () => {
    stubRepositoryPath(REPO_PATH);

    await renderLoginPage();

    expect(dispatched.actions.some((action) => action.type === "replace")).toBe(
      true
    );
  });

  it("reads once per mount, so the state it produces cannot re-trigger it", async () => {
    stubRepositoryPath(REPO_PATH);
    const { rerender } = await renderLoginPage();

    // The read renames the current branch, re-running the effect on the same
    // mount; without the ref each re-entry dispatches another read.
    persisted.branchName = "mytest3";
    await act(async () => {
      rerender(<LoginPage />);
    });

    expect(loreLoadRepository).toHaveBeenCalledTimes(1);
  });

  it("keeps loading a repository the persisted state does not describe", async () => {
    persisted.repositoryPath = "/other-repo";
    stubRepositoryPath(REPO_PATH);

    await renderLoginPage();

    expect(loreLoadRepository).toHaveBeenCalledWith({
      path: REPO_PATH,
      authToken: "tok",
      forceCheckAuth: true,
      operation: expect.any(String),
    });
  });

  // The differing-path load fulfils into this effect's own deps; the re-run
  // takes the matching-path branch and must not read the repo a second time.
  it("does not re-read after the differing-path load lands", async () => {
    persisted.repositoryPath = "/other-repo";
    stubRepositoryPath(REPO_PATH);
    const { rerender } = await renderLoginPage();

    persisted.repositoryPath = REPO_PATH;
    persisted.branchName = "mytest3";
    await act(async () => {
      rerender(<LoginPage />);
    });

    expect(loreLoadRepository).toHaveBeenCalledTimes(1);
  });

  it("falls through to the repositories list without a valid CLI path", async () => {
    stubRepositoryPath("", false);

    await renderLoginPage();

    expect(loreLoadRepository).not.toHaveBeenCalled();
    expect(dispatched.actions.some((action) => action.type === "push")).toBe(
      true
    );
  });
});
