// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ClassNames } from "@emotion/react";
import { ComboBox, Divider, Toggle, themeVars } from "@epicgames/eds-react";
import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  dispatchBranchListRefresh,
  branchListRefreshRule,
} from "@renderer/state/middlewares/branchListRefreshRules";
import { branchFilterSelector } from "@renderer/state/selectors/branchFilterSelector";
import {
  lastLoadedRepositoryBranchesSelector,
  lastLoadedRepositoryHasNoCompletedBranchListSelector,
  noBranches,
} from "@renderer/state/selectors/lastLoadedRepositoryBranchesSelectedFileSelector";
import {
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryIsLocalOnlySelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { setBranchFilter } from "@renderer/state/slices/globalSlice";
import { spacing } from "@renderer/theme/spacing";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import { BranchSelectorListItem } from "./BranchSelectorListItem";

import type { Option } from "@epicgames/eds-react";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { CssProps } from "@renderer/theme/styles";
import type { KeyboardEvent } from "react";

const mapBranchToOption =
  (prefix: LoreBranchLocation) => (b: LoreBranchListEntryEventData) => ({
    "branch-id": b.id,
    label: b.name,
    value: `${prefix}-${b.id}`,
  });

const dividerValue = "branch-selector-divider";

// EDS filters options by label, so the divider's label is the search text.
const dividerOption = (search: string): Option<string> => ({
  value: dividerValue,
  label: search,
  disabled: true,
});

const matchesSearch = (label: string, search: string) =>
  label.toLowerCase().includes(search.toLowerCase());

const branchSelectorStyle: CssProps = {
  minWidth: "450px",
};

const menuStyle: CssProps = {
  "& [role='option'][aria-disabled='true']": {
    opacity: 1,
    cursor: "default",
  },
};

const dividerStyle: CssProps = {
  position: "absolute",
  insetInline: 0,
  top: "50%",
};

const selectorRowStyle: CssProps = {
  display: "flex",
  alignItems: "flex-end",
  gap: spacing(2),
};

// The row aligns to the field's bottom (its label sits above); this centres the
// shorter toggle on the field.
const remoteToggleStyle: CssProps = { marginBottom: spacing(0.5) };

const rowHeight = themeVars.selection.area.child.lg;
const menuBorderAndPadding = "4px";

const virtualizationConfig = { mode: "dynamic" as const };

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
  const isRemoteOn = useAppSelector(
    (state) => branchFilterSelector(state).remote
  );
  const isLocalOnly = useAppSelector(lastLoadedRepositoryIsLocalOnlySelector);
  const offersRemote = !!repositoryId && !isLocalOnly;
  const onToggleRemote = useCallback(
    (remote: boolean) => {
      dispatch(setBranchFilter({ remote }));
    },
    [dispatch]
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
      dispatchBranchListRefresh(
        dispatch,
        { id: repositoryId, repositoryPath },
        branchListRefreshRule("view")
      );
    }
  }, [dispatch, repositoryId, repositoryPath]);

  const [inputValue, setInputValue] = useState("");
  const search = inputValue === value?.label ? "" : inputValue;

  const localOptions = useMemo(
    () => branches.local.map(mapBranchToOption(LoreBranchLocation.LOCAL)),
    [branches]
  );
  const remoteOptions = useMemo(
    () => branches.remote.map(mapBranchToOption(LoreBranchLocation.REMOTE)),
    [branches]
  );

  const showDivider = useMemo(
    () =>
      localOptions.some((o) => matchesSearch(o.label, search)) &&
      remoteOptions.some((o) => matchesSearch(o.label, search)),
    [localOptions, remoteOptions, search]
  );

  const options = useMemo<Option<string>[]>(
    () => [
      ...localOptions,
      ...(showDivider ? [dividerOption(search)] : []),
      ...remoteOptions,
    ],
    [localOptions, remoteOptions, search, showDivider]
  );

  const comboBoxRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // EDS resets its input silently when the selected branch is picked again.
  const syncInputValue = useCallback((menu: HTMLDivElement | null) => {
    menuRef.current = menu;
    const input = comboBoxRef.current?.querySelector("input");
    if (menu && input) {
      setInputValue(input.value);
    }
  }, []);

  // EDS's wrap from the first row to the last breaks the next Up arrow.
  const stopWrapToLastRow = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const focused =
        menuRef.current?.querySelector<HTMLElement>("[data-focus]");
      if (event.key === "ArrowUp" && focused?.dataset.index === "0") {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    []
  );

  const visibleCount = useMemo(
    () => options.filter((o) => matchesSearch(o.label, search)).length,
    [options, search]
  );

  const menuHeight = `calc(${visibleCount} * ${rowHeight} + ${menuBorderAndPadding})`;

  const onChange = useCallback(
    (selectedItem: Option<string>) => {
      onBranchChange?.(selectedItem["branch-id"]);
      setValue(selectedItem);
    },
    [onBranchChange]
  );

  const renderListItem = useCallback(
    (option: Option<string>) =>
      option.value === dividerValue ? (
        <Divider css={dividerStyle} />
      ) : (
        <BranchSelectorListItem label={option.label} highlight={search} />
      ),
    [search]
  );

  // Portal into #root (ends above the native console view) so the menu height is capped
  // there, not hidden under the console. Overrides EDS's in-modal portal.
  const portalContainer = document.getElementById("root");

  return (
    <div css={selectorRowStyle}>
      <ClassNames>
        {({ css }) => (
          <ComboBox
            ref={comboBoxRef}
            css={branchSelectorStyle}
            portalContainer={portalContainer}
            size="sm"
            label={t("branch")}
            options={options}
            value={value}
            clearable={false}
            placeholder="-"
            onChange={onChange}
            onInputChange={setInputValue}
            onKeyDownCapture={stopWrapToLastRow}
            menuProps={{
              ref: syncInputValue,
              className: css(menuStyle),
              style: { overflowX: "hidden", height: menuHeight },
            }}
            virtualized
            virtualizationConfig={virtualizationConfig}
            renderListItem={renderListItem}
          />
        )}
      </ClassNames>
      {offersRemote && (
        <Toggle
          size="sm"
          css={remoteToggleStyle}
          label={t("branches.remote")}
          selected={isRemoteOn}
          onChange={onToggleRemote}
        />
      )}
    </div>
  );
};
