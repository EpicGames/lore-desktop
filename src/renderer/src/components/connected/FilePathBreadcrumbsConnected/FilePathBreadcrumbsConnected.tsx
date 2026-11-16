// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { BreadcrumbItem, Breadcrumbs, themeVars } from "@epicgames/eds-react";
import { CopyToClipboardButton } from "@renderer/components/CopyToClipboardButton";
import { useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryFileTreeSelectedFileSelector } from "@renderer/state/selectors/lastLoadedRepositoryFileTreeSelectedFileSelector";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";

const containerStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: themeVars.size.dimension[4],
};

export const FilePathBreadcrumbsConnected = () => {
  const { t } = useTranslation();
  const file = useAppSelector(lastLoadedRepositoryFileTreeSelectedFileSelector);

  const filePathChunks = useMemo(
    () => file?.path?.split("/").filter(Boolean),
    [file?.path]
  );

  if (!file?.path || !filePathChunks?.length) {
    return null;
  }

  return (
    <div css={containerStyle}>
      <Breadcrumbs variant="secondary" aria-label="Breadcrumbs">
        {filePathChunks.map((chunk, idx) => (
          <BreadcrumbItem key={idx}>{chunk}</BreadcrumbItem>
        ))}
      </Breadcrumbs>
      <CopyToClipboardButton
        clipboardContents={file.path}
        suppliedTooltipText={t("filesTree.file.breadcrumbs.copyPath")}
      />
    </div>
  );
};
