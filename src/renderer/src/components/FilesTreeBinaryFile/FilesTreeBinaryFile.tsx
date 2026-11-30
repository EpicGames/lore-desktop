// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { FileIcon, Text, themeVars } from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import { labelForAssetKey } from "@renderer/utils/assetMetadataLabels";
import { PREVIEWABLE_BINARY_EXTENSIONS } from "@shared/fs";
import { memo, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { FilesTreeFile } from "@renderer/state/selectors/lastLoadedRepositoryFileTreeSelectedFileSelector";
import type { CssProps } from "@renderer/theme/styles";
import type { CSSProperties } from "react";

const containerStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  height: "100%",
  width: "100%",
  overflow: "auto",
};

const centeredStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
  alignItems: "center",
  height: "100%",
  width: "100%",
  padding: spacing(2),
  gap: spacing(),
};

const thumbnailSectionStyle: CssProps = {
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  padding: spacing(4),
  borderBottom: `1px solid ${themeVars.color.border.subtle}`,
  background: themeVars.color.background.elevated.low,
};

const thumbnailImgStyle: CssProps = {
  maxWidth: "100%",
  maxHeight: "320px",
  height: "fit-content",
  width: "fit-content",
};

const thumbnailPlaceholderStyle: CssProps = {
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  minHeight: "192px",
  padding: spacing(4),
  borderBottom: `1px solid ${themeVars.color.border.subtle}`,
  background: themeVars.color.background.elevated.low,
};

const captionStyle: CssProps = {
  padding: spacing(1, 4),
  color: themeVars.color.foreground.secondary,
  borderBottom: `1px solid ${themeVars.color.border.subtle}`,
  background: themeVars.color.background.elevated.low,
};

const rowStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: spacing(25),
  padding: spacing(1, 4),
};

const rowEvenStyle: CSSProperties = {
  background: themeVars.color.background.elevated.low,
};

const rowKeyStyle: CssProps = {
  flexShrink: 0,
};

const rowValueStyle: CssProps = {
  flex: "1 1 0",
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  textAlign: "right",
};

// Long values wrap in the right column (clamped) with the key top-aligned
// instead of stacking; full text stays in the title tooltip.
const LONG_VALUE_CHARS = 48;
const LONG_VALUE_LINE_CLAMP = 3;

const rowLongStyle: CSSProperties = {
  alignItems: "flex-start",
  padding: spacing(2, 4),
};

const rowValueLongStyle: CSSProperties = {
  whiteSpace: "normal",
  wordBreak: "break-word",
  display: "-webkit-box",
  WebkitBoxOrient: "vertical",
  WebkitLineClamp: LONG_VALUE_LINE_CLAMP,
};

export interface IFilesTreeBinaryFileProps {
  filePath: string;
  file: FilesTreeFile;
}

// Renders metadata table + optional thumbnail for .uasset/.umap files;
// every other binary gets the "preview not supported" state, as in the web client.
export const FilesTreeBinaryFile = memo(function FilesTreeBinaryFile({
  filePath,
  file,
}: IFilesTreeBinaryFileProps) {
  const { t } = useTranslation();
  const fileName = filePath.split("/").pop() ?? "";
  const dotIndex = fileName.lastIndexOf(".");
  const extension =
    dotIndex > 0 ? fileName.slice(dotIndex + 1).toLowerCase() : "";
  // Large binaries load without content, so size comes from byteLength; it is
  // 0 only when unknown (a deleted file), since an empty file is never binary.
  const byteLength = file.byteLength ?? 0;
  const details = [
    extension && `${extension.toUpperCase()} file`,
    byteLength > 0 && `${Math.ceil(byteLength / 1024)} KB`,
  ]
    .filter(Boolean)
    .join(", ");

  const isUasset = PREVIEWABLE_BINARY_EXTENSIONS.has(extension);

  const preview = isUasset ? file.uassetPreview : null;
  const metadata = preview?.metadata ?? [];
  const thumbnail = preview?.thumbnail ?? null;

  const [thumbnailSrc, setThumbnailSrc] = useState<string | null>(null);
  const prevBlobUrl = useRef<string | null>(null);
  useEffect(() => {
    if (prevBlobUrl.current) {
      URL.revokeObjectURL(prevBlobUrl.current);
      prevBlobUrl.current = null;
    }
    if (!thumbnail) {
      setThumbnailSrc(null);
      return;
    }
    const url = URL.createObjectURL(
      new Blob([thumbnail.data], { type: thumbnail.mime })
    );
    prevBlobUrl.current = url;
    setThumbnailSrc(url);
    return () => {
      URL.revokeObjectURL(url);
      prevBlobUrl.current = null;
    };
  }, [thumbnail]);

  if (!isUasset || (metadata.length === 0 && !thumbnailSrc)) {
    return (
      <div css={centeredStyle}>
        <FileIcon
          size={32}
          color="secondary"
          aria-hidden
          data-testid="preview-unsupported-icon"
        />
        <Text variant="headingSM">
          {file.isTooLargeToPreview
            ? t("filesTree.files.too-large-to-preview")
            : t("filesTree.files.preview-not-supported")}
        </Text>
        {details && (
          <Text variant="uiSM" color="secondary">
            {details}
          </Text>
        )}
      </div>
    );
  }

  return (
    <div css={containerStyle}>
      {thumbnailSrc ? (
        <div css={thumbnailSectionStyle}>
          <img css={thumbnailImgStyle} src={thumbnailSrc} alt={filePath} />
        </div>
      ) : (
        <div css={thumbnailPlaceholderStyle}>
          <Text variant="uiLG" color="secondary">
            {t("filesTree.files.preview-not-supported")}
          </Text>
        </div>
      )}
      {metadata.length > 0 && (
        <>
          <Text variant="uiXS" css={captionStyle}>
            {t("filesTree.files.uasset-metadata-caption")}
          </Text>
          {metadata.map((tag, index) => {
            const isLong = tag.value.length > LONG_VALUE_CHARS;
            return (
              <div
                key={tag.key}
                css={rowStyle}
                style={{
                  ...(index % 2 === 0 && rowEvenStyle),
                  ...(isLong && rowLongStyle),
                }}
              >
                <Text variant="uiSM" css={rowKeyStyle}>
                  {labelForAssetKey(tag.key)}
                </Text>
                <Text
                  variant="uiSM"
                  css={rowValueStyle}
                  style={isLong ? rowValueLongStyle : undefined}
                  title={tag.value}
                >
                  {tag.value}
                </Text>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
});
