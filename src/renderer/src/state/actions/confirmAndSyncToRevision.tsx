// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Text, themeVars } from "@epicgames/eds-react";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { openOperation } from "@renderer/observability/operation";
import { toOperationRef } from "@renderer/observability/operationRefs";
import { isCancellation } from "@renderer/utils/awaitLoreInvoke";
import i18n from "@renderer/utils/i18n";
import { Trans } from "react-i18next";
import { ulid } from "ulid";

import {
  confirmationDialog,
  ConfirmationDialogResponse,
} from "./confirmationDialog";
import { loreRevisionSync } from "./loreRevisionSync";
import {
  isRevisionSyncBranchUnreachable,
  revisionSyncSwitchBranchName,
} from "./revisionSyncSwitchBranch";
import { lastLoadedRepositorySelector } from "../selectors/lastLoadedRepositorySelector";
import { lastLoadedRepositoryStagingCountSelector } from "../selectors/lastLoadedRepositoryStagingCountSelector";
import { addAlertBanner } from "../slices/alertBannersSlice";

import type { RootState } from "../store";
import type { CssProps } from "@renderer/theme/styles";
import type { OperationTrigger } from "@shared/observabilityOperations";

// Shared by the revision-history CTA and the branch-explorer bridge so both
// render the same dialog. Rejects if the sync fails.
export interface ConfirmAndSyncToRevisionArgs {
  revision: string;
  revisionNumber: number;
  title: string;
  branchId?: string;
  // Who asked; the sync operation opens only once the dialog is confirmed, so
  // its duration excludes the user's think time.
  trigger?: Extract<OperationTrigger, "user" | "plugin">;
}

const dialogPrimaryTextStyle: CssProps = {
  marginBottom: themeVars.size.dimension[12],
};

// Same repository loreRevisionSync is handed below, so both resolve the same
// switch.
function branchToSwitchTo(
  state: RootState,
  branchId: string | undefined
): string | null {
  return revisionSyncSwitchBranchName(
    state,
    lastLoadedRepositorySelector(state)?.id,
    branchId
  );
}

export const confirmAndSyncToRevision = createAsyncThunk<
  void,
  ConfirmAndSyncToRevisionArgs,
  { state: RootState }
>(
  "lore/confirmAndSyncToRevision",
  async (
    { revision, revisionNumber, title, branchId, trigger = "user" },
    { dispatch, getState }
  ) => {
    const t = i18n.t;

    // This flow passes reset:true below, so the SDK discards staged changes
    // instead of rejecting with "Unable to sync when there is a staged
    // state" like the plain sync button does. Guard here so both entry
    // points block consistently instead of one silently dropping staged work.
    // A branch the host cannot name is refused for the same reason:
    // loreRevisionSync would reject it. Checked again after the dialog,
    // since staging can change while it is open.
    const isBlocked = (): boolean => {
      const { staged } = lastLoadedRepositoryStagingCountSelector(getState());
      if (staged > 0) {
        dispatch(
          addAlertBanner({
            id: ulid(),
            status: "warning",
            message: t("revisions.toast.stagedSyncBlocked"),
          })
        );
        return true;
      }
      if (
        isRevisionSyncBranchUnreachable(
          getState(),
          lastLoadedRepositorySelector(getState())?.id,
          branchId
        )
      ) {
        dispatch(
          addAlertBanner({
            id: ulid(),
            status: "critical",
            message: t("revisions.toast.syncBranchUnknown"),
          })
        );
        return true;
      }
      return false;
    };

    if (isBlocked()) return;

    const switchBranchName = branchToSwitchTo(getState(), branchId);

    const dialogResult = await dispatch(
      confirmationDialog({
        title: t("revisions.dialog.sync.title"),
        content: (
          <div>
            <Text variant="paragraphMD" css={dialogPrimaryTextStyle}>
              <Trans
                i18nKey="revisions.dialog.sync.primaryText"
                t={t}
                values={{
                  message: title,
                  revisionNumber,
                  revision: revision.slice(0, 7),
                }}
                components={{
                  strong: <strong></strong>,
                }}
              />
            </Text>
            {switchBranchName ? (
              <Text variant="paragraphMD" css={dialogPrimaryTextStyle}>
                {t("revisions.dialog.sync.branchSwitchText", {
                  branch: switchBranchName,
                })}
              </Text>
            ) : null}
            <Text variant="paragraphMD" color="critical">
              {t("revisions.dialog.sync.warningText")}
            </Text>
          </div>
        ),
        confirmButtonText: t("revisions.dialog.button.sync"),
        confirmButtonVariant: "critical",
      })
    ).unwrap();

    if (dialogResult.response !== ConfirmationDialogResponse.CONFIRM) return;
    if (isBlocked()) return;

    const repository = lastLoadedRepositorySelector(getState());
    if (!repository) return;

    const operation = openOperation("sync", trigger);
    try {
      await dispatch(
        loreRevisionSync({
          repositoryPath: repository.repositoryPath,
          repositoryId: repository.id,
          revision,
          branchId,
          reset: true,
          showProgress: true,
          force: true,
          operation: toOperationRef(operation),
        })
      ).unwrap();
    } catch (error) {
      operation.settle(isCancellation(error) ? "cancelled" : "error");
      throw error;
    }
    operation.settle("ok");
  }
);
