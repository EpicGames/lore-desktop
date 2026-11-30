// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { confirmAndMergeBranch } from "./confirmAndMergeBranch";
import { ConfirmationDialogResponse } from "./confirmationDialog";
import { lastLoadedRepositorySelectedBranchSelector } from "../selectors/lastLoadedRepositorySelectedBranchSelector";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";

import type * as ConfirmationDialogModule from "./confirmationDialog";

vi.mock("@renderer/utils/i18n", () => ({ default: { t: (k: string) => k } }));

vi.mock("./confirmationDialog", async (importOriginal) => {
  const actual = await importOriginal<typeof ConfirmationDialogModule>();
  return {
    ...actual,
    confirmationDialog: vi.fn(() => ({ __kind: "confirm" })),
  };
});

vi.mock("./loreBranchDiff", () => ({
  loreBranchDiff: vi.fn(() => ({ __kind: "diff" })),
}));

vi.mock("../selectors/lastLoadedRepositorySelectedBranchSelector", () => ({
  lastLoadedRepositorySelectedBranchSelector: vi.fn(),
}));

vi.mock("../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
}));

const REPO = { id: "repo-1", repositoryPath: "/repo" };

describe("confirmAndMergeBranch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lastLoadedRepositorySelector).mockReturnValue(
      REPO as unknown as ReturnType<typeof lastLoadedRepositorySelector>
    );
    vi.mocked(lastLoadedRepositorySelectedBranchSelector).mockReturnValue({
      name: "main",
    } as unknown as ReturnType<
      typeof lastLoadedRepositorySelectedBranchSelector
    >);
  });

  it("aborts the diff when the checking dialog is closed", async () => {
    const abort = vi.fn();
    const dispatch = vi.fn((action: { __kind?: string }) => {
      if (action?.__kind === "confirm") {
        return Promise.resolve({
          response: ConfirmationDialogResponse.CANCEL,
        });
      }
      return { abort, unwrap: () => Promise.resolve(undefined) };
    });
    await confirmAndMergeBranch({ branchName: "feature" })(
      dispatch,
      vi.fn(() => ({ confirmationDialog: { open: false } })),
      undefined
    );

    expect(abort).toHaveBeenCalled();
  });
});
