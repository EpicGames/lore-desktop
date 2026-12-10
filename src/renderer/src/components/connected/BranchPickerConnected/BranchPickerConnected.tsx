// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Divider,
  ProgressIndicator,
  Text,
  TextField,
  themeVars,
} from "@epicgames/eds-react";
import { BranchFilterChipsConnected } from "@renderer/components/connected/BranchFilterChipsConnected";
import { useAppSelector } from "@renderer/state/hooks";
import {
  lastLoadedRepositoryDefaultBranchIdSelector,
  lastLoadedRepositoryDefaultBranchNameSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import { FIELD_LIMITS } from "@renderer/utils/fieldLimits";
import { isDefaultBranch } from "@renderer/utils/sortBranchList";
import { debounce } from "radash";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Virtualizer } from "virtua";

import { BranchOption } from "./BranchOption";

import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { CssProps } from "@renderer/theme/styles";
import type { KeyboardEvent } from "react";
import type { VirtualizerHandle } from "virtua";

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

interface IBranchPickerConnectedProps {
  branches: {
    local: LoreBranchListEntryEventData[];
    remote: LoreBranchListEntryEventData[];
  };
  currentBranchId?: string | null;
  isLoading?: boolean;
  isListingRemote?: boolean;
  showFilterChips?: boolean;
  onSelect: (branch: LoreBranchListEntryEventData) => void;
}

const ActiveOptionIndexContext = createContext(-1);

interface IIndexedBranchOptionProps {
  index: number;
  id: string;
  branch: LoreBranchListEntryEventData;
  isCurrent: boolean;
  isDefault?: boolean;
  onSelect: (branch: LoreBranchListEntryEventData) => void;
}

const IndexedBranchOption = ({
  index,
  id,
  branch,
  isCurrent,
  isDefault,
  onSelect,
}: IIndexedBranchOptionProps) => {
  const activeIndex = useContext(ActiveOptionIndexContext);
  return (
    <BranchOption
      id={id}
      branch={branch}
      isCurrent={isCurrent}
      isActive={index === activeIndex}
      isDefault={isDefault}
      onClick={onSelect}
    />
  );
};

const filterBranches = (
  branches: IBranchPickerConnectedProps["branches"],
  query: string
) => {
  if (!query) return branches;
  const needle = query.toLowerCase();
  return {
    local: branches.local.filter((branch) =>
      branch.name.toLowerCase().includes(needle)
    ),
    remote: branches.remote.filter((branch) =>
      branch.name.toLowerCase().includes(needle)
    ),
  };
};

// Mount only while open: search state resets on unmount and the input autofocuses.
export const BranchPickerConnected = ({
  branches,
  currentBranchId,
  isLoading,
  isListingRemote,
  showFilterChips,
  onSelect,
}: IBranchPickerConnectedProps) => {
  const { t } = useTranslation();
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const virtualizerRef = useRef<VirtualizerHandle>(null);
  const [inputValue, setInputValue] = useState("");
  const [searchValue, setSearchValue] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const defaultBranchId = useAppSelector(
    lastLoadedRepositoryDefaultBranchIdSelector
  );
  const defaultBranchName = useAppSelector(
    lastLoadedRepositoryDefaultBranchNameSelector
  );

  const debouncedSearch = useMemo(
    () =>
      debounce({ delay: SEARCH_DEBOUNCE }, (value: string) => {
        setSearchValue(value);
      }),
    []
  );

  const handleSearch = useCallback(
    (value: string) => {
      setInputValue(value);
      setActiveIndex(-1);
      debouncedSearch(value);
    },
    [debouncedSearch]
  );

  useEffect(() => {
    return () => {
      debouncedSearch.cancel();
    };
  }, [debouncedSearch]);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  const branchesFiltered = useMemo(
    () => filterBranches(branches, searchValue),
    [branches, searchValue]
  );

  const flatOptions = useMemo(
    () => [
      ...branchesFiltered.local.map((branch) => ({
        branch,
        location: "local" as const,
      })),
      ...branchesFiltered.remote.map((branch) => ({
        branch,
        location: "remote" as const,
      })),
    ],
    [branchesFiltered]
  );

  const showDivider =
    !!branchesFiltered.local.length && !!branchesFiltered.remote.length;
  const clampedActiveIndex =
    activeIndex >= 0 && activeIndex < flatOptions.length ? activeIndex : -1;
  const activeOptionId =
    clampedActiveIndex >= 0
      ? `${listboxId}-opt-${clampedActiveIndex}`
      : undefined;

  const handleSearchKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (
        event.key !== "ArrowDown" &&
        event.key !== "ArrowUp" &&
        event.key !== "Enter"
      ) {
        return;
      }

      const pendingFilter = inputValue !== searchValue;
      const effectiveFiltered = pendingFilter
        ? filterBranches(branches, inputValue)
        : branchesFiltered;
      const effectiveOptions = pendingFilter
        ? [...effectiveFiltered.local, ...effectiveFiltered.remote]
        : flatOptions.map((item) => item.branch);
      const effectiveShowDivider =
        !!effectiveFiltered.local.length && !!effectiveFiltered.remote.length;
      const count = effectiveOptions.length;

      if (pendingFilter) {
        debouncedSearch.cancel();
        setSearchValue(inputValue);
      }

      if (count === 0) return;

      const currentActive = pendingFilter ? -1 : clampedActiveIndex;

      if (event.key === "ArrowDown") {
        event.preventDefault();
        const next = currentActive < count - 1 ? currentActive + 1 : 0;
        setActiveIndex(next);
        const virtualIndex =
          effectiveShowDivider && next >= effectiveFiltered.local.length
            ? next + 1
            : next;
        virtualizerRef.current?.scrollToIndex(virtualIndex, {
          align: "nearest",
        });
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        const next = currentActive > 0 ? currentActive - 1 : count - 1;
        setActiveIndex(next);
        const virtualIndex =
          effectiveShowDivider && next >= effectiveFiltered.local.length
            ? next + 1
            : next;
        virtualizerRef.current?.scrollToIndex(virtualIndex, {
          align: "nearest",
        });
      } else if (event.key === "Enter" && currentActive >= 0) {
        event.preventDefault();
        onSelect(effectiveOptions[currentActive]);
      }
    },
    [
      branches,
      branchesFiltered,
      clampedActiveIndex,
      debouncedSearch,
      flatOptions,
      inputValue,
      onSelect,
      searchValue,
    ]
  );

  const options = useMemo(() => {
    // An empty list while remote is still loading (only Remote on) is not "No results".
    const isEmpty = flatOptions.length === 0;
    if (isLoading || (isEmpty && isListingRemote)) {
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
      location: string,
      index: number
    ) => (
      <IndexedBranchOption
        key={`${location}-${branch.id}`}
        index={index}
        id={`${listboxId}-opt-${index}`}
        branch={branch}
        isCurrent={branch.id === currentBranchId}
        isDefault={isDefaultBranch(branch, defaultBranchId, defaultBranchName)}
        onSelect={onSelect}
      />
    );

    const localCount = branchesFiltered.local.length;

    return (
      <Virtualizer ref={virtualizerRef} itemSize={OPTION_ROW_SIZE}>
        {[
          ...branchesFiltered.local.map((branch, index) =>
            renderOption(branch, "local", index)
          ),
          ...(showDivider
            ? [
                <Divider
                  key="branch-options-divider"
                  css={optionDividerStyle}
                />,
              ]
            : []),
          ...branchesFiltered.remote.map((branch, index) =>
            renderOption(branch, "remote", localCount + index)
          ),
        ]}
      </Virtualizer>
    );
  }, [
    branchesFiltered,
    currentBranchId,
    defaultBranchId,
    defaultBranchName,
    flatOptions.length,
    isLoading,
    isListingRemote,
    listboxId,
    onSelect,
    showDivider,
    t,
  ]);

  return (
    <div css={textFieldWrapperStyle}>
      {showFilterChips && (
        <div css={chipsWrapperStyle}>
          <BranchFilterChipsConnected locations={PICKER_FILTER_LOCATIONS} />
        </div>
      )}
      <TextField
        inputProps={{
          ref: inputRef,
          role: "combobox",
          "aria-expanded": true,
          "aria-controls": listboxId,
          "aria-activedescendant": activeOptionId,
          "aria-autocomplete": "list",
          maxLength: FIELD_LIMITS.SEARCH,
          "aria-label": t("branches.selector.placeholder"),
          onKeyDown: handleSearchKeyDown,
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
      <ActiveOptionIndexContext.Provider value={clampedActiveIndex}>
        <div id={listboxId} role="listbox" css={optionsWrapperCss}>
          {options}
        </div>
      </ActiveOptionIndexContext.Provider>
    </div>
  );
};
