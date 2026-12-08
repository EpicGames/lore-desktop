// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { confirmAndArchiveBranch } from "./confirmAndArchiveBranch";
import {
  confirmationDialog,
  ConfirmationDialogResponse,
} from "./confirmationDialog";
import { loreBranchArchive } from "./loreBranchArchive";
import en from "../../translations/en/common.json";
import {
  lastLoadedRepositoryDefaultBranchNameSelector,
  lastLoadedRepositorySelector,
} from "../selectors/lastLoadedRepositorySelector";
import { addAlertBanner } from "../slices/alertBannersSlice";

import type * as ConfirmationDialogModule from "./confirmationDialog";

vi.mock("@renderer/utils/i18n", () => ({ default: { t: (k: string) => k } }));

vi.mock("./confirmationDialog", async (importOriginal) => {
  const actual = await importOriginal<typeof ConfirmationDialogModule>();
  return {
    ...actual,
    confirmationDialog: vi.fn(() => ({ __kind: "confirm" })),
  };
});

vi.mock("./loreBranchArchive", () => ({
  loreBranchArchive: vi.fn(() => ({ __kind: "archive" })),
}));

vi.mock("../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
  lastLoadedRepositoryDefaultBranchNameSelector: vi.fn(),
}));

const REPO = { id: "repo-1", repositoryPath: "/repo" };

function makeDispatch(response: ConfirmationDialogResponse) {
  return vi.fn((action: { __kind?: string }) => {
    if (action?.__kind === "confirm") {
      return { unwrap: () => Promise.resolve({ response }) };
    }
    return { unwrap: () => Promise.resolve(undefined) };
  });
}

describe("confirmAndArchiveBranch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lastLoadedRepositorySelector).mockReturnValue(
      REPO as unknown as ReturnType<typeof lastLoadedRepositorySelector>
    );
    // "main" matches the production fallback, so existing fixtures (branchName
    // "main") keep testing the default-branch path without change.
    vi.mocked(lastLoadedRepositoryDefaultBranchNameSelector).mockReturnValue(
      "main"
    );
  });

  it("archives with showProgress when confirmed", async () => {
    const dispatch = makeDispatch(ConfirmationDialogResponse.CONFIRM);
    await confirmAndArchiveBranch({ branchName: "feature" })(
      dispatch,
      vi.fn(() => ({})),
      undefined
    );

    expect(loreBranchArchive).toHaveBeenCalledWith({
      repositoryId: "repo-1",
      repositoryPath: "/repo",
      branch: "feature",
      showProgress: true,
    });
  });

  it("does not archive when cancelled", async () => {
    const dispatch = makeDispatch(ConfirmationDialogResponse.CANCEL);
    await confirmAndArchiveBranch({ branchName: "feature" })(
      dispatch,
      vi.fn(() => ({})),
      undefined
    );

    expect(loreBranchArchive).not.toHaveBeenCalled();
  });

  it("surfaces a warning and skips the dialog for the default branch", async () => {
    const dispatch = makeDispatch(ConfirmationDialogResponse.CONFIRM);
    await confirmAndArchiveBranch({ branchName: "main" })(
      dispatch,
      vi.fn(() => ({ branches: { defaultBranchName: "main" } })),
      undefined
    );

    expect(confirmationDialog).not.toHaveBeenCalled();
    expect(loreBranchArchive).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: addAlertBanner.type,
        payload: expect.objectContaining({
          status: "warning",
          message: "branches.toast.cannotArchiveDefault",
        }),
      })
    );
  });

  it("skips the dialog when the branch is already being archived", async () => {
    const dispatch = makeDispatch(ConfirmationDialogResponse.CONFIRM);
    await confirmAndArchiveBranch({ branchName: "feature" })(
      dispatch,
      vi.fn(() => ({
        branches: {
          archivingBranches: {
            "repo-1": { feature: { requestId: "r1", status: "pending" } },
          },
        },
      })),
      undefined
    );

    expect(confirmationDialog).not.toHaveBeenCalled();
    expect(loreBranchArchive).not.toHaveBeenCalled();
  });

  it("does not archive when an archive started while the dialog was open", async () => {
    const dispatch = makeDispatch(ConfirmationDialogResponse.CONFIRM);
    const getState = vi
      .fn()
      // Default-branch check and the pre-dialog guard see no archive.
      .mockReturnValueOnce({})
      .mockReturnValueOnce({})
      .mockReturnValue({
        branches: {
          archivingBranches: {
            "repo-1": { feature: { requestId: "r1", status: "pending" } },
          },
        },
      });
    await confirmAndArchiveBranch({ branchName: "feature" })(
      dispatch,
      getState,
      undefined
    );

    expect(confirmationDialog).toHaveBeenCalled();
    expect(loreBranchArchive).not.toHaveBeenCalled();
  });

  it("tells the user the branch can be restored instead of warning it is permanent", async () => {
    await confirmAndArchiveBranch({ branchName: "feature" })(
      makeDispatch(ConfirmationDialogResponse.CANCEL),
      vi.fn(() => ({})),
      undefined
    );

    const { content } = vi.mocked(confirmationDialog).mock.calls[0][0];
    render(<>{content}</>);

    expect(
      screen.queryByText("branches.dialog.archive.restoreHint")
    ).not.toBeNull();
    expect(screen.queryByText(/criticalText/)).toBeNull();
  });

  it("words the archive confirmation as reversible", () => {
    expect(en["branches.dialog.archive.primaryText"]).not.toMatch(
      /permanently/i
    );
    expect(en["branches.dialog.archive.restoreHint"]).toMatch(
      /restore.*Branches page.*Archived/
    );
    // Branch Explorer only lists archived branches that still have live children.
    expect(en["branches.dialog.archive.restoreHint"]).not.toMatch(
      /Branch Explorer/
    );
    expect(en).not.toHaveProperty("branches.dialog.archive.criticalText");
  });
});
