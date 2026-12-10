// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { confirmAndSyncToRevision } from "./confirmAndSyncToRevision";
import {
  confirmationDialog,
  ConfirmationDialogResponse,
} from "./confirmationDialog";
import { loreRevisionSync } from "./loreRevisionSync";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";
import { lastLoadedRepositoryStagingCountSelector } from "../selectors/lastLoadedRepositoryStagingCountSelector";

import type * as ConfirmationDialogModule from "./confirmationDialog";

// Echoes the branch interpolation so the switch sentence's target is assertable.
vi.mock("@renderer/utils/i18n", () => ({
  default: {
    t: (k: string, o?: { branch?: string }) =>
      o?.branch ? `${k}|${o.branch}` : k,
  },
}));

vi.mock("./confirmationDialog", async (importOriginal) => {
  const actual = await importOriginal<typeof ConfirmationDialogModule>();
  return {
    ...actual,
    confirmationDialog: vi.fn(() => ({ __kind: "confirm" })),
  };
});

vi.mock("./loreRevisionSync", () => ({
  loreRevisionSync: vi.fn(() => ({ __kind: "sync" })),
}));

vi.mock("../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
}));

vi.mock("../selectors/lastLoadedRepositoryStagingCountSelector", () => ({
  lastLoadedRepositoryStagingCountSelector: vi.fn(),
}));

const REPO = { id: "repo-1", repositoryPath: "/repo" };
const NO_BRANCHES_STATE = { branches: { selectedBranchId: null, list: {} } };
const ARGS = {
  revision: "hash150",
  revisionNumber: 150,
  title: "msg",
  branchId: "b1",
};

// dispatch resolves the confirm dialog with `response`; all else is a no-op.
function makeDispatch(response: ConfirmationDialogResponse) {
  return vi.fn((action: { __kind?: string }) => {
    if (action?.__kind === "confirm") {
      return { unwrap: () => Promise.resolve({ response }) };
    }
    return { unwrap: () => Promise.resolve(undefined) };
  });
}

describe("confirmAndSyncToRevision", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lastLoadedRepositorySelector).mockReturnValue(
      REPO as unknown as ReturnType<typeof lastLoadedRepositorySelector>
    );
    vi.mocked(lastLoadedRepositoryStagingCountSelector).mockReturnValue({
      staged: 0,
      total: 0,
    });
  });

  it("syncs with reset/force/showProgress when confirmed", async () => {
    const dispatch = makeDispatch(ConfirmationDialogResponse.CONFIRM);
    await confirmAndSyncToRevision(ARGS)(
      dispatch,
      vi.fn(() => NO_BRANCHES_STATE),
      undefined
    );

    expect(loreRevisionSync).toHaveBeenCalledWith({
      repositoryPath: "/repo",
      repositoryId: "repo-1",
      revision: "hash150",
      branchId: "b1",
      reset: true,
      showProgress: true,
      force: true,
      operation: expect.any(String),
    });
  });

  it("does not sync when cancelled", async () => {
    const dispatch = makeDispatch(ConfirmationDialogResponse.CANCEL);
    await confirmAndSyncToRevision(ARGS)(
      dispatch,
      vi.fn(() => NO_BRANCHES_STATE),
      undefined
    );

    expect(loreRevisionSync).not.toHaveBeenCalled();
  });

  it("does not sync when changes were staged while the dialog was open", async () => {
    // Nothing staged when the dialog opens; something staged by the time the
    // user confirms.
    vi.mocked(lastLoadedRepositoryStagingCountSelector)
      .mockReturnValueOnce({ staged: 0, total: 0 })
      .mockReturnValue({ staged: 1, total: 1 });
    const dispatch = makeDispatch(ConfirmationDialogResponse.CONFIRM);
    await confirmAndSyncToRevision(ARGS)(
      dispatch,
      vi.fn(() => NO_BRANCHES_STATE),
      undefined
    );

    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ __kind: "confirm" })
    );
    expect(loreRevisionSync).not.toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          status: "warning",
          message: "revisions.toast.stagedSyncBlocked",
        }),
      })
    );
  });

  it("blocks the sync and warns instead of confirming when staged changes exist", async () => {
    vi.mocked(lastLoadedRepositoryStagingCountSelector).mockReturnValue({
      staged: 2,
      total: 2,
    });
    const dispatch = makeDispatch(ConfirmationDialogResponse.CONFIRM);
    await confirmAndSyncToRevision(ARGS)(
      dispatch,
      vi.fn(() => NO_BRANCHES_STATE),
      undefined
    );

    expect(loreRevisionSync).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ __kind: "confirm" })
    );
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          status: "warning",
          message: "revisions.toast.stagedSyncBlocked",
        }),
      })
    );
  });

  describe("branch switch notice", () => {
    const SWITCH_KEY = "revisions.dialog.sync.branchSwitchText";
    const state = {
      branches: {
        selectedBranchId: "b-current",
        list: {
          "repo-1": {
            local: { "b-current": { name: "feature" } },
            remote: { b1: { name: "main" } },
          },
        },
      },
    };

    const renderDialogFor = async (branchId: string | undefined) => {
      const dispatch = makeDispatch(ConfirmationDialogResponse.CANCEL);
      await confirmAndSyncToRevision({ ...ARGS, branchId })(
        dispatch,
        vi.fn(() => state),
        undefined
      );
      const { content } = vi.mocked(confirmationDialog).mock.calls[0][0];
      return render(<>{content}</>).container.textContent ?? "";
    };

    it("names the branch the sync will switch to when it is not the current one", async () => {
      expect(await renderDialogFor("b1")).toContain(`${SWITCH_KEY}|main`);
    });

    it("says nothing about switching for a revision on the current branch", async () => {
      expect(await renderDialogFor("b-current")).not.toContain(SWITCH_KEY);
    });

    it("says nothing about switching when no branch is given", async () => {
      expect(await renderDialogFor(undefined)).not.toContain(SWITCH_KEY);
    });

    // loreRevisionSync can't switch to a branch it can't name, so syncing
    // would reset the current branch onto a revision from elsewhere.
    it("refuses with an error toast when the other branch can't be named", async () => {
      const dispatch = makeDispatch(ConfirmationDialogResponse.CONFIRM);
      await confirmAndSyncToRevision({ ...ARGS, branchId: "b-gone" })(
        dispatch,
        vi.fn(() => state),
        undefined
      );

      expect(confirmationDialog).not.toHaveBeenCalled();
      expect(loreRevisionSync).not.toHaveBeenCalled();
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            status: "critical",
            message: "revisions.toast.syncBranchUnknown",
          }),
        })
      );
    });
  });
});
