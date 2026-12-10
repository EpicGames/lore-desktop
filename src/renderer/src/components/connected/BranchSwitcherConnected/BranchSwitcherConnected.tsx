// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  BranchIcon,
  Button,
  ChevronDownIcon,
  Counter,
  Divider,
  ProgressIndicator,
  Text,
  TextField,
  themeVars,
  Tooltip,
} from "@epicgames/eds-react";
import { BranchFilterChipsConnected } from "@renderer/components/connected/BranchFilterChipsConnected";
import { Popover } from "@renderer/components/Popover";
import { openOperation } from "@renderer/observability/operation";
import { toOperationRef } from "@renderer/observability/operationRefs";
import { loreBranchSwitch } from "@renderer/state/actions/loreBranchSwitch";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  dispatchBranchListRefresh,
  branchListRefreshRule,
} from "@renderer/state/middlewares/branchListRefreshRules";
import { effectiveBranchFilterSelector } from "@renderer/state/selectors/branchFilterSelector";
import {
  lastLoadedRepositoryBranchesSelector,
  lastLoadedRepositoryBranchListNeedsRefetchSelector,
  lastLoadedRepositoryHasNoCompletedBranchListSelector,
  lastLoadedRepositoryIsListingBranchesSelector,
  noBranches,
} from "@renderer/state/selectors/lastLoadedRepositoryBranchesSelectedFileSelector";
import { lastLoadedRepositoryCurrentBranchHasStagedFilesSelector } from "@renderer/state/selectors/lastLoadedRepositoryCurrentBranchHasStagedFilesSelector";
import { lastLoadedRepositorySelectedBranchSelector } from "@renderer/state/selectors/lastLoadedRepositorySelectedBranchSelector";
import {
  lastLoadedRepositoryDefaultBranchIdSelector,
  lastLoadedRepositoryDefaultBranchNameSelector,
  lastLoadedRepositoryBranchListSelector,
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import { isCancellation } from "@renderer/utils/awaitLoreInvoke";
import { FIELD_LIMITS } from "@renderer/utils/fieldLimits";
import { isDefaultBranch } from "@renderer/utils/sortBranchList";
import { debounce } from "radash";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Virtualizer } from "virtua";

import { BranchOption } from "./BranchOption";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { CssProps } from "@renderer/theme/styles";

const SEARCH_DEBOUNCE = 250;
const PICKER_FILTER_LOCATIONS = ["local", "remote"] as const;
// minHeight 26px plus spacing(1) padding on each side.
const OPTION_ROW_SIZE = 34;

const textFieldWrapperStyle: CssProps = {
  marginBottom: themeVars.size.dimension[6],
};

const chipsWrapperStyle: CssProps = {
  padding: spacing(1.75, 2, 2),
  "&:empty": { display: "none" },
};

const textFieldStyle: CssProps = {
  padding: themeVars.size.dimension[4],
  marginBottom: themeVars.size.dimension[6],
};

const buttonStyle: CssProps = {
  display: "flex",
  alignItems: "center",
};

const buttonPressedStyle: CssProps = {
  backgroundColor: themeVars.color.background.fill.subtle.press,
};

const buttonContentStyle: CssProps = { display: "flex", alignItems: "center" };

const textStyle: CssProps = {
  color: themeVars.color.foreground.accent,
};

const dotStyle: CssProps = {
  height: themeVars.size.dimension.px[4],
  width: themeVars.size.dimension.px[4],
  padding: 0,
  marginLeft: spacing(0.5),
};

const branchIconStyle: CssProps = {
  margin: spacing(0, 1.5),
  color: themeVars.color.foreground.accent,
};

const chevronIconStyle: CssProps = {
  margin: spacing(0, 1.5),
};

const popoverWrapperCss: CssProps = { width: "max-content" };

const popoverCss: CssProps = {
  width: "260px",
  padding: themeVars.size.dimension[4],
  border: `${themeVars.size.borderWidth[1]} solid ${themeVars.color.border.subdued}`,
};

const noResultsCss: CssProps = {
  height: themeVars.size.dimension.px[32],
  display: "flex",
  alignItems: "center",
  padding: spacing(0, 2),
};

// ProgressIndicator has no size prop; size is controlled via css.
const spinnerStyle: CssProps = {
  flexShrink: 0,
  width: "16px",
  height: "16px",
};

const loadingCss: CssProps = { ...noResultsCss, gap: spacing(2) };

const optionsWrapperCss: CssProps = {
  maxHeight: "340px",
  overflowY: "auto",
  overflowX: "hidden",
};

const optionDividerStyle: CssProps = {
  margin: spacing(2),
};

export const BranchSwitcherConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [searchValue, setSearchValue] = useState("");
  const defaultBranchId = useAppSelector(
    lastLoadedRepositoryDefaultBranchIdSelector
  );
  const defaultBranchName = useAppSelector(
    lastLoadedRepositoryDefaultBranchNameSelector
  );
  const currentBranch = useAppSelector(
    lastLoadedRepositorySelectedBranchSelector
  );
  const currentBranchHasStagedFiles = useAppSelector(
    lastLoadedRepositoryCurrentBranchHasStagedFilesSelector
  );

  const isSwitchingBranch = useAppSelector(
    (state) => state.branches.isSwitchingBranch
  );
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const repositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );
  const hasNoCompletedList = useAppSelector(
    lastLoadedRepositoryHasNoCompletedBranchListSelector
  );
  const isListingBranches = useAppSelector(
    lastLoadedRepositoryIsListingBranchesSelector
  );
  const isColdListing = hasNoCompletedList && isListingBranches;
  // `listing` is also set for cache-served calls; only a running stream is loading.
  const isListingRemote = useAppSelector(
    (state) =>
      !!lastLoadedRepositoryBranchListSelector(state)
        ?.activeBranchListCommandIds?.remote
  );
  const branches = useAppSelector((state) =>
    isPopoverOpen && !hasNoCompletedList
      ? lastLoadedRepositoryBranchesSelector(state, false, true)
      : noBranches
  );
  const branchListNeedsRefetch = useAppSelector(
    lastLoadedRepositoryBranchListNeedsRefetchSelector
  );
  const pickerFilter = useAppSelector(effectiveBranchFilterSelector);

  const debouncedSearch = useMemo(
    () =>
      debounce({ delay: SEARCH_DEBOUNCE }, (value: string) => {
        setSearchValue(value);
      }),
    []
  );

  const handleSearch = (value: string) => {
    setInputValue(value);
    debouncedSearch(value);
  };

  useEffect(() => {
    return () => {
      debouncedSearch.cancel();
    };
  }, [debouncedSearch]);

  useEffect(() => {
    if (inputRef.current && isPopoverOpen) {
      inputRef.current.focus();
    }
  }, [isPopoverOpen]);

  const branchesFiltered = useMemo(() => {
    const local = pickerFilter.local ? branches.local : noBranches.local;
    const needle = searchValue.toLowerCase();
    return searchValue
      ? {
          local: local.filter((branch) =>
            branch.name.toLowerCase().includes(needle)
          ),
          remote: branches.remote.filter((branch) =>
            branch.name.toLowerCase().includes(needle)
          ),
        }
      : { local, remote: branches.remote };
  }, [branches, pickerFilter.local, searchValue]);

  const handlePopoverToggle = useCallback(
    (internalOpen: boolean) => {
      setIsPopoverOpen(internalOpen);
      if (!internalOpen) {
        debouncedSearch.cancel();
        setInputValue("");
        setSearchValue("");
        return;
      }
      if (!branchListNeedsRefetch || !repositoryId || !repositoryPath) return;

      // Opening is this dropdown's only refetch trigger: a first fetch that
      // failed or was cancelled would otherwise strand the list. Non-forced,
      // so loreQueue joins an in-flight read or serves its cached result.
      //
      // showProgress also buys the middleware's FAILED toast and banner — a
      // silent failure here reads as a bug with no explanation.
      dispatchBranchListRefresh(
        dispatch,
        { id: repositoryId, repositoryPath },
        branchListRefreshRule("view"),
        { showProgress: true }
      );
    },
    [
      branchListNeedsRefetch,
      debouncedSearch,
      dispatch,
      repositoryId,
      repositoryPath,
    ]
  );

  const onBranchClick = useCallback(
    async (branch: LoreBranchListEntryEventData) => {
      if (repositoryId && repositoryPath) {
        const operation = openOperation("switchBranch", "user");
        try {
          handlePopoverToggle(false);
          await dispatch(
            loreBranchSwitch({
              repositoryId,
              repositoryPath,
              branch: branch.name,
              showProgress: true,
              operation: toOperationRef(operation),
            })
          ).unwrap();
          operation.settle("ok");
        } catch (error) {
          operation.settle(isCancellation(error) ? "cancelled" : "error");
          console.error((error as Error).message ?? String(error));
        }
      }
    },
    [dispatch, handlePopoverToggle, repositoryId, repositoryPath]
  );

  const currentBranchId = currentBranch?.id;

  const options = useMemo(() => {
    // An empty list while remote is still loading (only Remote on) is not "No results".
    const isEmpty =
      !branchesFiltered.local.length && !branchesFiltered.remote.length;
    if (isColdListing || (isEmpty && isListingRemote)) {
      return (
        <div css={loadingCss}>
          <ProgressIndicator
            variant="circular"
            aria-label={t("branches.selector.loading")}
            css={spinnerStyle}
          />
          <Text variant="uiLG">{t("branches.selector.loading")}</Text>
        </div>
      );
    }

    if (isEmpty) {
      return (
        <div css={noResultsCss}>
          <Text variant="uiLG">{t("noResults")}</Text>
        </div>
      );
    }

    // A pushed branch is in both lists under one id, so the key carries the
    // location too.
    const renderOption = (
      branch: LoreBranchListEntryEventData,
      location: string
    ) => (
      <BranchOption
        key={`${location}-${branch.id}`}
        branch={branch}
        isCurrent={branch.id === currentBranchId}
        isDefault={isDefaultBranch(branch, defaultBranchId, defaultBranchName)}
        onClick={onBranchClick}
      />
    );

    const showDivider =
      !!branchesFiltered.local.length && !!branchesFiltered.remote.length;

    return (
      <Virtualizer itemSize={OPTION_ROW_SIZE}>
        {[
          ...branchesFiltered.local.map((branch) =>
            renderOption(branch, "local")
          ),
          ...(showDivider
            ? [
                <Divider
                  key="branch-options-divider"
                  css={optionDividerStyle}
                />,
              ]
            : []),
          ...branchesFiltered.remote.map((branch) =>
            renderOption(branch, "remote")
          ),
        ]}
      </Virtualizer>
    );
  }, [
    branchesFiltered,
    currentBranchId,
    defaultBranchId,
    defaultBranchName,
    isColdListing,
    isListingRemote,
    onBranchClick,
    t,
  ]);

  return (
    <Popover
      open={isPopoverOpen}
      verticalOffset={4}
      onOpenChange={(internalOpen) => {
        handlePopoverToggle(internalOpen);
      }}
      wrapperCss={popoverWrapperCss}
      rootCss={popoverCss}
      trigger={
        <Tooltip
          label={t("branches.cta.tooltip.stagedFiles")}
          disabled={!currentBranchHasStagedFiles}
        >
          <Button
            css={[buttonStyle, isPopoverOpen && buttonPressedStyle]}
            variant="ghost"
            icon={<BranchIcon size={16} css={branchIconStyle} />}
            disabled={!!currentBranchHasStagedFiles || isSwitchingBranch}
            size="sm"
          >
            <div css={buttonContentStyle}>
              <Text variant="uiSM" css={textStyle}>
                {currentBranch?.name}
              </Text>
              {currentBranchHasStagedFiles && (
                <Counter
                  dot
                  value=""
                  dotLabel="branch-has-staged-changes"
                  css={dotStyle}
                />
              )}
              <ChevronDownIcon css={chevronIconStyle} size={12} />
            </div>
          </Button>
        </Tooltip>
      }
    >
      {isPopoverOpen ? (
        <div css={textFieldWrapperStyle}>
          <div css={chipsWrapperStyle}>
            <BranchFilterChipsConnected locations={PICKER_FILTER_LOCATIONS} />
          </div>
          <TextField
            inputProps={{
              ref: inputRef,
              maxLength: FIELD_LIMITS.SEARCH,
              "aria-label": t("branches.selector.placeholder"),
            }}
            label={null}
            css={textFieldStyle}
            value={inputValue}
            onChange={handleSearch}
            placeholder={t("branches.selector.placeholder")}
            size="sm"
          />
          {/* virtua scrolls its direct parent: keep the Virtualizer an immediate
              child of this max-height, overflow:auto wrapper. */}
          <div css={optionsWrapperCss}>{options}</div>
        </div>
      ) : null}
    </Popover>
  );
};
