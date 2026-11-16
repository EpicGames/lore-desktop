// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Radio, RadioGroup, Text, themeVars } from "@epicgames/eds-react";
import { FilePathBreadcrumbsConnected } from "@renderer/components/connected/FilePathBreadcrumbsConnected";
import { spacing } from "@renderer/theme/spacing";
import { notDisplayedStyle, type CssProps } from "@renderer/theme/styles";
import { ConflictResolutionSide } from "@shared/conflicts";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { FilesTreeImageFile } from "../FilesTreeImageFile";

const radioGroupWrapperStyle: CssProps = {
  flex: 1,
  display: "flex",
};

const conflictingImageFileWrapperStyle: CssProps = {
  display: "flex",
  flexDirection: "row",
  flex: 1,
  overflow: "hidden",
  borderRadius: themeVars.size.borderRadius[4],
};

const imageFileWrapperStyle: CssProps = {
  display: "flex",
  width: "50%",
  flexDirection: "column",
  border: `1px solid ${themeVars.color.border.subtle}`,
};

const imageFileWrapperHoverStyle: CssProps = {
  "&:hover": {
    cursor: "pointer",
    ["> div"]: {
      backgroundColor: themeVars.color.background.elevated.high,
    },
  },
};

const imageFileWrapperNonSelectableStyle: CssProps = {};

const imageFileWrapperLeftStyle: CssProps = { borderRight: 0 };

const imageFileWrapperRightStyle: CssProps = {
  borderLeft: `1px solid ${themeVars.color.border.subtle}`,
};

const imageFileHeaderStyle: CssProps = {
  flex: 1,
  display: "flex",
  minHeight: "30px",
  height: "30px",
  flexGrow: 0,
  alignItems: "center",
  background: themeVars.color.neutral[200],
  borderBottom: `1px solid ${themeVars.color.border.subtle}`,
  padding: spacing(1, 2),
};

export interface IFilesTreeConflictingImageFileProps {
  repositoryPath: string;
  filePath: string;
  selectedValue: ConflictResolutionSide;
  onChange?: (value: ConflictResolutionSide) => void;
  isSelectable?: boolean;
  currentBranchAtRevision: string | null;
  incomingBranchAtRevision: string | null;
  byteLength?: number;
}

export const FilesTreeConflictingImageFile = ({
  repositoryPath,
  filePath,
  selectedValue = ConflictResolutionSide.INDETERMINATE,
  onChange,
  isSelectable = false,
  currentBranchAtRevision,
  incomingBranchAtRevision,
  byteLength,
}: IFilesTreeConflictingImageFileProps) => {
  const { t } = useTranslation();

  const onRadioChange = useCallback(
    (value: string) => {
      if (isSelectable) {
        onChange?.(value as ConflictResolutionSide);
      }
    },
    [isSelectable, onChange]
  );

  const onSideClick = useCallback(
    (side: ConflictResolutionSide) => () => {
      if (isSelectable) {
        onChange?.(side);
      }
    },
    [isSelectable, onChange]
  );

  return (
    <>
      <FilePathBreadcrumbsConnected />
      <RadioGroup
        css={radioGroupWrapperStyle}
        aria-label={t("filesTree.files.conflictingImageFile.label")}
        value={selectedValue}
        onChange={onRadioChange}
      >
        <div css={conflictingImageFileWrapperStyle}>
          <div
            css={[
              imageFileWrapperStyle,
              imageFileWrapperLeftStyle,
              isSelectable
                ? imageFileWrapperHoverStyle
                : imageFileWrapperNonSelectableStyle,
            ]}
            onClick={onSideClick(ConflictResolutionSide.OURS)}
          >
            <div css={imageFileHeaderStyle}>
              {isSelectable ? (
                <Radio
                  value={ConflictResolutionSide.OURS}
                  label={
                    <Text variant="uiMD" color="secondary">
                      {currentBranchAtRevision
                        ? `${t("current")}: ${currentBranchAtRevision}`
                        : t("current")}
                    </Text>
                  }
                />
              ) : (
                <Text variant="uiMD" color="secondary">
                  {t("current")}
                  {currentBranchAtRevision
                    ? `: ${currentBranchAtRevision}`
                    : ""}
                </Text>
              )}
            </div>
            <FilesTreeImageFile
              repositoryPath={repositoryPath}
              filePath={filePath}
              byteLength={byteLength}
              showRemovedOnError
            />
          </div>
          <div
            css={[
              imageFileWrapperStyle,
              imageFileWrapperRightStyle,
              isSelectable
                ? imageFileWrapperHoverStyle
                : imageFileWrapperNonSelectableStyle,
            ]}
            onClick={onSideClick(ConflictResolutionSide.THEIRS)}
          >
            <div css={imageFileHeaderStyle}>
              {isSelectable ? (
                <Radio
                  value={ConflictResolutionSide.THEIRS}
                  label={
                    <Text variant="uiMD" color="secondary">
                      {incomingBranchAtRevision
                        ? `${t("incoming")}: ${incomingBranchAtRevision}`
                        : t("incoming")}
                    </Text>
                  }
                />
              ) : incomingBranchAtRevision ? (
                <Text variant="uiMD" color="secondary">
                  {t("incoming")}: {incomingBranchAtRevision}
                </Text>
              ) : (
                <Text variant="uiMD" color="secondary">
                  {t("incoming")}
                </Text>
              )}
            </div>
            <FilesTreeImageFile
              repositoryPath={repositoryPath}
              filePath={filePath}
              variant="theirs"
              byteLength={byteLength}
              showRemovedOnError
            />
          </div>
        </div>
        <Radio
          css={notDisplayedStyle}
          value={ConflictResolutionSide.INDETERMINATE}
          label={ConflictResolutionSide.INDETERMINATE}
        />
      </RadioGroup>
    </>
  );
};
