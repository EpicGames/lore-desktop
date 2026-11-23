// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ComboBox } from "@epicgames/eds-react";
import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { loreBranchList } from "@renderer/state/actions/loreBranchList";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  lastLoadedRepositoryBranchesSelector,
  lastLoadedRepositoryHasNoCompletedBranchListSelector,
  noBranches,
} from "@renderer/state/selectors/lastLoadedRepositoryBranchesSelectedFileSelector";
import {
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import type { Option } from "@epicgames/eds-react";
import type { ComboBoxDivider } from "@epicgames/eds-react/dist/base/ComboBox";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { CssProps } from "@renderer/theme/styles";

const mapBranchToOption =
  (prefix: LoreBranchLocation) => (b: LoreBranchListEntryEventData) => ({
    "branch-id": b.id,
    label: b.name,
    value: `${prefix}-${b.id}`,
  });

const branchSelectorStyle: CssProps = {
  minWidth: "450px",
};

const menuProps = { style: { overflowX: "hidden" as const } };

interface IBranchesSelectorConnectedProps {
  selectedBranchId?: string | null;
  onBranchChange?: (branchId: string) => void;
}

export const BranchSelectorConnected = ({
  selectedBranchId,
  onBranchChange,
}: IBranchesSelectorConnectedProps) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const repositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );
  const [value, setValue] = useState<{
    label: string;
    value: string;
  } | null>(null);
  const hasNoCompletedList = useAppSelector(
    lastLoadedRepositoryHasNoCompletedBranchListSelector
  );
  const branches = useAppSelector((state) =>
    hasNoCompletedList
      ? noBranches
      : lastLoadedRepositoryBranchesSelector(state, false, true)
  );
  const currentBranch = useMemo(() => {
    if (!selectedBranchId || !branches) {
      return null;
    }
    return (
      branches.local.find((b) => b.id === selectedBranchId) ||
      branches.remote.find((b) => b.id === selectedBranchId) ||
      null
    );
  }, [branches, selectedBranchId]);

  useLayoutEffect(() => {
    if (currentBranch) {
      setValue({
        label: currentBranch.name ?? "",
        value: `${currentBranch.location ?? LoreBranchLocation.LOCAL}-${currentBranch.id ?? ""}`,
      });
    }
  }, [currentBranch]);

  useEffect(() => {
    if (repositoryId && repositoryPath) {
      dispatch(
        loreBranchList({
          repositoryId,
          path: repositoryPath,
        })
      );
    }
  }, [dispatch, repositoryId, repositoryPath]);

  const options = useMemo(() => {
    if (!branches) {
      return [];
    }

    return ([] as (Option<string> | ComboBoxDivider)[]).concat(
      branches.local.map(mapBranchToOption(LoreBranchLocation.LOCAL)),
      { divider: true },
      branches.remote.map(mapBranchToOption(LoreBranchLocation.REMOTE))
    );
  }, [branches]);

  const onChange = useCallback(
    (selectedItem: Option<string>) => {
      onBranchChange?.(selectedItem["branch-id"]);
      setValue(selectedItem);
    },
    [onBranchChange]
  );

  // Portal into #root (ends above the native console view) so the menu height is capped
  // there, not hidden under the console. Overrides EDS's in-modal portal.
  const portalContainer = document.getElementById("root");

  return (
    <ComboBox
      css={branchSelectorStyle}
      portalContainer={portalContainer}
      size="sm"
      label={t("branch")}
      options={options}
      value={value}
      clearable={false}
      placeholder="-"
      searchHighlight
      onChange={onChange}
      menuProps={menuProps}
    />
  );
};
