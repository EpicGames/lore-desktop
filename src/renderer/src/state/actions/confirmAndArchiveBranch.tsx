// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Text } from "@epicgames/eds-react";
import { createAsyncThunk } from "@reduxjs/toolkit";
import i18n from "@renderer/utils/i18n";
import { Trans } from "react-i18next";
import { ulid } from "ulid";

import {
  confirmationDialog,
  ConfirmationDialogResponse,
} from "./confirmationDialog";
import { loreBranchArchive } from "./loreBranchArchive";
import {
  lastLoadedRepositoryDefaultBranchNameSelector,
  lastLoadedRepositorySelector,
} from "../selectors/lastLoadedRepositorySelector";
import { addAlertBanner } from "../slices/alertBannersSlice";

import type { RootState } from "../store";

// Shared by the branch-list CTA and the branch-explorer bridge so both render
// the same dialog. Rejects if the archive fails.
export interface ConfirmAndArchiveBranchArgs {
  branchName: string;
}

const isArchiving = (state: RootState, branchName: string): boolean => {
  const repositoryId = lastLoadedRepositorySelector(state)?.id;
  if (!repositoryId) return false;
  return !!state.branches?.archivingBranches?.[repositoryId]?.[branchName];
};

export const confirmAndArchiveBranch = createAsyncThunk<
  void,
  ConfirmAndArchiveBranchArgs,
  { state: RootState }
>(
  "lore/confirmAndArchiveBranch",
  async ({ branchName }, { dispatch, getState }) => {
    const t = i18n.t;

    // lore archives the default branch with a misleading "branch not found"
    // error; the viz lane menu can't disable the option. (ref 20928)
    const defaultBranchName =
      lastLoadedRepositoryDefaultBranchNameSelector(getState());
    if (branchName === defaultBranchName) {
      dispatch(
        addAlertBanner({
          id: ulid(),
          status: "warning",
          message: t("branches.toast.cannotArchiveDefault", { branchName }),
        })
      );
      return;
    }

    if (isArchiving(getState(), branchName)) return;

    const dialogResult = await dispatch(
      confirmationDialog({
        title: t("branches.dialog.archive.title", { branchName }),
        content: (
          <div>
            <Text variant="paragraphMD">
              <Trans
                i18nKey="branches.dialog.archive.primaryText"
                t={t}
                values={{
                  branchName: branchName.toUpperCase(),
                }}
                components={{
                  strong: <strong></strong>,
                }}
              />
            </Text>
            <Text variant="paragraphMD">
              {t("branches.dialog.archive.restoreHint")}
            </Text>
          </div>
        ),
        confirmButtonText: t("branches.dialog.button.archive"),
        confirmButtonVariant: "critical",
      })
    ).unwrap();

    if (dialogResult.response !== ConfirmationDialogResponse.CONFIRM) return;

    // Re-checked: another entry point (viz lane menu, plugin bridge) may have
    // started the same archive while this dialog was open.
    const repository = lastLoadedRepositorySelector(getState());
    if (!repository || isArchiving(getState(), branchName)) return;

    await dispatch(
      loreBranchArchive({
        repositoryId: repository.id,
        repositoryPath: repository.repositoryPath,
        branch: branchName,
        showProgress: true,
      })
    ).unwrap();
  }
);
