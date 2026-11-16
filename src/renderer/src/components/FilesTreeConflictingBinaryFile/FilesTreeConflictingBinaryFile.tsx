// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Radio, RadioGroup, Text, themeVars } from "@epicgames/eds-react";
import { FilePathBreadcrumbsConnected } from "@renderer/components/connected/FilePathBreadcrumbsConnected";
import { spacing } from "@renderer/theme/spacing";
import { notDisplayedStyle, type CssProps } from "@renderer/theme/styles";
import { ConflictResolutionSide } from "@shared/conflicts";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { FilesTreeBinaryFile } from "../FilesTreeBinaryFile";

import type { FilesTreeFile } from "@renderer/state/selectors/lastLoadedRepositoryFileTreeSelectedFileSelector";

const radioGroupWrapperStyle: CssProps = {
  flex: 1,
  display: "flex",
};

const conflictingBinaryFileWrapperStyle: CssProps = {
  display: "flex",
  flexDirection: "row",
  flex: 1,
  overflow: "hidden",
  borderRadius: themeVars.size.borderRadius[4],
};

const binaryFileWrapperStyle: CssProps = {
  display: "flex",
  width: "50%",
  flexDirection: "column",
  border: `1px solid ${themeVars.color.border.subtle}`,
};

const binaryFileWrapperHoverStyle: CssProps = {
  "&:hover": {
    cursor: "pointer",
    ["> div"]: {
      backgroundColor: themeVars.color.background.elevated.high,
    },
  },
};

const binaryFileWrapperNonSelectableStyle: CssProps = {};

const binaryFileWrapperLeftStyle: CssProps = { borderRight: 0 };

const binaryFileWrapperRightStyle: CssProps = {
  borderLeft: `1px solid ${themeVars.color.border.subtle}`,
};

const binaryFileHeaderStyle: CssProps = {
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

// Let the metadata/thumbnail panel fill the space below the header and scroll
// on its own (FilesTreeBinaryFile's container is height:100% overflow:auto).
const binaryFileScrollStyle: CssProps = {
  flex: 1,
  minHeight: 0,
  display: "flex",
  overflow: "hidden",
};

export interface IFilesTreeConflictingBinaryFileProps {
  filePath: string;
  oursFile: FilesTreeFile;
  theirsFile: FilesTreeFile;
  selectedValue: ConflictResolutionSide;
  onChange?: (value: ConflictResolutionSide) => void;
  isSelectable?: boolean;
  currentBranchAtRevision: string | null;
  incomingBranchAtRevision: string | null;
}

export const FilesTreeConflictingBinaryFile = ({
  filePath,
  oursFile,
  theirsFile,
  selectedValue = ConflictResolutionSide.INDETERMINATE,
  onChange,
  isSelectable = false,
  currentBranchAtRevision,
  incomingBranchAtRevision,
}: IFilesTreeConflictingBinaryFileProps) => {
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

  const currentLabel = currentBranchAtRevision
    ? `${t("current")}: ${currentBranchAtRevision}`
    : t("current");
  const incomingLabel = incomingBranchAtRevision
    ? `${t("incoming")}: ${incomingBranchAtRevision}`
    : t("incoming");

  return (
    <>
      <FilePathBreadcrumbsConnected />
      <RadioGroup
        css={radioGroupWrapperStyle}
        aria-label={t("filesTree.files.conflictingBinaryFile.label")}
        value={selectedValue}
        onChange={onRadioChange}
      >
        <div css={conflictingBinaryFileWrapperStyle}>
          <div
            css={[
              binaryFileWrapperStyle,
              binaryFileWrapperLeftStyle,
              isSelectable
                ? binaryFileWrapperHoverStyle
                : binaryFileWrapperNonSelectableStyle,
            ]}
            onClick={onSideClick(ConflictResolutionSide.OURS)}
          >
            <div css={binaryFileHeaderStyle}>
              {isSelectable ? (
                <Radio
                  value={ConflictResolutionSide.OURS}
                  label={
                    <Text variant="uiMD" color="secondary">
                      {currentLabel}
                    </Text>
                  }
                />
              ) : (
                <Text variant="uiMD" color="secondary">
                  {currentLabel}
                </Text>
              )}
            </div>
            <div css={binaryFileScrollStyle}>
              <FilesTreeBinaryFile filePath={filePath} file={oursFile} />
            </div>
          </div>
          <div
            css={[
              binaryFileWrapperStyle,
              binaryFileWrapperRightStyle,
              isSelectable
                ? binaryFileWrapperHoverStyle
                : binaryFileWrapperNonSelectableStyle,
            ]}
            onClick={onSideClick(ConflictResolutionSide.THEIRS)}
          >
            <div css={binaryFileHeaderStyle}>
              {isSelectable ? (
                <Radio
                  value={ConflictResolutionSide.THEIRS}
                  label={
                    <Text variant="uiMD" color="secondary">
                      {incomingLabel}
                    </Text>
                  }
                />
              ) : (
                <Text variant="uiMD" color="secondary">
                  {incomingLabel}
                </Text>
              )}
            </div>
            <div css={binaryFileScrollStyle}>
              <FilesTreeBinaryFile filePath={filePath} file={theirsFile} />
            </div>
          </div>
        </div>
        {/* Hidden member so the controlled RadioGroup has a matching option
            for the INDETERMINATE (nothing-selected-yet) value; same pattern as
            FilesTreeConflictingImageFile. */}
        <Radio
          css={notDisplayedStyle}
          value={ConflictResolutionSide.INDETERMINATE}
          label={ConflictResolutionSide.INDETERMINATE}
        />
      </RadioGroup>
    </>
  );
};
