// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ArrowRotateRightIcon, Button, Tooltip } from "@epicgames/eds-react";
import { openOperation } from "@renderer/observability/operation";
import { toOperationRef } from "@renderer/observability/operationRefs";
import { useFirstVisible } from "@renderer/observability/useFirstVisible";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  branchListRefreshOutcome,
  dispatchBranchListRefresh,
  branchListRefreshRule,
} from "@renderer/state/middlewares/branchListRefreshRules";
import { lastLoadedRepositoryIsListingLocalSelector } from "@renderer/state/selectors/lastLoadedRepositoryBranchesSelectedFileSelector";
import {
  lastLoadedRepositoryBranchListStatusSelector,
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { OperationHandle } from "@renderer/observability/operation";

export const ReloadBranchesButtonConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const repositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );
  const selectedBranchId = useAppSelector(
    (state) => state.branches.selectedBranchId
  );
  // A forced fetch bypasses loreQueue's dedup, so each click while the local
  // listing runs would queue another behind it. Remote is slow; it never gates.
  const isListingLocal = useAppSelector(
    lastLoadedRepositoryIsListingLocalSelector
  );

  // The button stays enabled while remote lists, so extra clicks would queue
  // one full forced remote stream each.
  const isListingRemote = useAppSelector(
    (state) =>
      lastLoadedRepositoryBranchListStatusSelector(state, "remote").listing
  );

  const [operation, setOperation] = useState<OperationHandle>();
  const [listedOperation, setListedOperation] = useState<OperationHandle>();
  // The rows sit beside this button, so they re-render in the commit that
  // lands the list; that commit is the first one showing the reload.
  useFirstVisible(
    operation,
    operation !== undefined && listedOperation === operation
  );

  const onButtonClick = useCallback(() => {
    if (repositoryId && repositoryPath && selectedBranchId) {
      const rule = branchListRefreshRule("manual");
      const listOperation = openOperation("branchesList", "user");
      setOperation(listOperation);
      void Promise.resolve(
        dispatchBranchListRefresh(
          dispatch,
          { id: repositoryId, repositoryPath },
          isListingRemote ? { ...rule, remote: "none" } : rule,
          { showProgress: true, operation: toOperationRef(listOperation) }
        )
      ).then(
        (finals) => {
          const outcome = branchListRefreshOutcome(finals);
          if (outcome !== "ok") {
            listOperation.settle(outcome);
            return;
          }
          setListedOperation(listOperation);
          listOperation.settleWhenVisible("ok");
        },
        () => listOperation.settle("error")
      );
    }
  }, [
    dispatch,
    repositoryId,
    repositoryPath,
    selectedBranchId,
    isListingRemote,
  ]);

  return (
    <Tooltip label={t("branches.reloadButtonTooltip")}>
      <Button
        icon={<ArrowRotateRightIcon />}
        variant="ghost"
        size="sm"
        aria-label={t("branches.reloadButtonTooltip")}
        disabled={isListingLocal}
        onClick={onButtonClick}
      />
    </Tooltip>
  );
};
