// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Only remaining filter after "show out of view" moved to its own banner
// — a direct toggle instead of a popover for one option. Solid-vs-ghost
// icon button per the View Filters v2 prototype's `.ib` header button.

import {
  FileIcon,
  FunnelIcon,
  IconButton,
  Text,
  Tooltip,
} from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { setFilesTreeFilters } from "@renderer/state/slices/filesTreeSlice";
import { spacing } from "@renderer/theme/spacing";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";

const filesTreeHeaderTitleStyle: CssProps = {
  marginRight: spacing(2),
};

const modifiedFilesButtonStyle: CssProps = {
  marginLeft: "auto",
  marginRight: spacing(2),
};

export const FilesTreeHeaderConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const filters = useAppSelector((state) => state.filesTree.filters);

  const onModifiedFilesToggle = useCallback(() => {
    dispatch(
      setFilesTreeFilters({
        ...filters,
        onlyModifiedFiles: !filters.onlyModifiedFiles,
      })
    );
  }, [dispatch, filters]);

  return (
    <>
      <FileIcon size={16} />
      <Text css={filesTreeHeaderTitleStyle} variant="paragraphMD">
        {t("filesTree.files")}
      </Text>
      <Tooltip label={t("filesTree.filters.modified-files.tooltip")}>
        <IconButton
          size="md"
          variant={filters.onlyModifiedFiles ? "solid" : "ghost"}
          icon={<FunnelIcon size={14} />}
          aria-label={t("filesTree.filters.modified-files")}
          aria-pressed={filters.onlyModifiedFiles}
          onClick={onModifiedFilesToggle}
          css={modifiedFilesButtonStyle}
        />
      </Tooltip>
    </>
  );
};
