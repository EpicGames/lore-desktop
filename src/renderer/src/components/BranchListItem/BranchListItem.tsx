// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Button,
  Counter,
  Tag,
  Text,
  themeVars,
  Tooltip,
} from "@epicgames/eds-react";
import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { spacing } from "@renderer/theme/spacing";
import { ellipsisStyle } from "@renderer/theme/styles";
import { getAvatarColor } from "@renderer/utils/avatarColors";
import { resolveDisplayName } from "@renderer/utils/resolveDisplayName";
import { memo, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { BranchListItemCTAConnected } from "../connected/BranchListItemCTAConnected";
import { OverridableSlot } from "../plugins/OverridableSlot";
import { UserAvatar } from "../UserAvatar";
import { BRANCH_GRID_COLUMNS } from "./branchGridColumns";

import type { AvatarProps } from "@epicgames/eds-react";
import type { LoreBranchListEntryEventData } from "@lore-vcs/sdk/types/events";
import type { CssProps } from "@renderer/theme/styles";

const branchItemRowStyle: CssProps = {
  display: "grid",
  gridTemplateColumns: BRANCH_GRID_COLUMNS,
  alignItems: "center",
  "&:hover": {
    backgroundColor: themeVars.color.background.fill.subtle.default,
    "& > *:last-child": {
      opacity: 1,
    },
  },
};

const branchItemContentStyle: CssProps = {
  height: "100%",
  minHeight: "32px",
  borderTop: `1px solid ${themeVars.color.neutral[100]}`,
};

const dotStyle: CssProps = {
  width: themeVars.size.dimension.px[4],
  height: themeVars.size.dimension.px[4],
  padding: 0,
};

const nameContainerStyle: CssProps = {
  paddingLeft: spacing(2),
  display: "flex",
  alignItems: "center",
  gap: spacing(1.5),
};

const locationTagsContainerStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: spacing(),
  padding: spacing(2),
};

const branchItemUserStyle: CssProps = {
  paddingLeft: spacing(2),
  display: "flex",
  width: "100%",
  alignItems: "center",
};
const branchItemUsernameStyle: CssProps = {
  paddingLeft: spacing(2),
};

const avatarStyle: CssProps = {
  span: {
    fontSize: themeVars.size.font[10],
    lineHeight: 1,
  },
};

const avatarProps: Omit<AvatarProps, "label"> = { size: "sm" };

export interface ILoreBranchExtended extends LoreBranchListEntryEventData {
  localRevision?: string;
  remoteRevision?: string;
  "creator-username"?: string;
  isArchived?: boolean;
}

const tagsContainerStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: spacing(),
};

const branchCtaContainerStyle: CssProps = {
  opacity: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: spacing(),
  flexWrap: "nowrap",
  "& > *": { flexShrink: 0 },
  paddingRight: spacing(2),
};

const firstItemBorderStyle: CssProps = {
  borderTopLeftRadius: spacing(3),
  borderTopRightRadius: spacing(3),
};

const lastItemBorderStyle: CssProps = {
  borderBottomLeftRadius: spacing(3),
  borderBottomRightRadius: spacing(3),
};

const cursorPointerStyle: CssProps = {
  cursor: "pointer",
};

const cursorDefaultStyle: CssProps = {
  cursor: "default",
};

const archivedRowStyle: CssProps = {
  cursor: "default",
  "& > *:not(:last-child)": { opacity: 0.6 },
};

const archivedCtaStyle: CssProps = { opacity: 1 };

const archivingRowStyle: CssProps = {
  opacity: 0.5,
  "&:hover": {
    backgroundColor: "transparent",
    "& > *:last-child": {
      opacity: 0,
    },
  },
};

export interface BranchListItemProps {
  branch: ILoreBranchExtended;
  isFirst: boolean;
  isLast: boolean;
  isCurrent: boolean;
  isDefault: boolean;
  hasStagedFiles?: boolean;
  isSwitchingBranch?: boolean;
  isArchiving?: boolean;
  isLocalOnly?: boolean;
  localIdentity?: string;
  onItemDoubleClick?: (branchName: string, isCurrent: boolean) => void;
  onRestore?: (branchId: string) => void;
}

export const BranchListItem = memo(
  ({
    branch,
    isFirst,
    isLast,
    isCurrent,
    isDefault,
    hasStagedFiles,
    isSwitchingBranch,
    isArchiving = false,
    isLocalOnly = false,
    localIdentity,
    onItemDoubleClick,
    onRestore,
  }: BranchListItemProps) => {
    const { t } = useTranslation();
    const [hasHovered, setHasHovered] = useState(false);

    const creatorName = resolveDisplayName({
      isLocalOnly,
      localIdentity,
      userId: branch.creator,
      resolvedName: branch["creator-username"],
    });

    const isArchived = !!branch.isArchived;

    const handleDoubleClick = useCallback(() => {
      if (isArchiving || isArchived) return;
      onItemDoubleClick?.(branch.name, isCurrent);
    }, [onItemDoubleClick, branch.name, isCurrent, isArchiving, isArchived]);

    const handleRestore = useCallback(() => {
      onRestore?.(branch.id);
    }, [onRestore, branch.id]);

    // The actions container goes inert rather than disabling each button so
    // plugin contributions in the slot, which take no disabled prop, are covered.
    return (
      <div
        css={[
          branchItemRowStyle,
          branchItemContentStyle,
          isFirst && firstItemBorderStyle,
          isLast && lastItemBorderStyle,
          isCurrent || isSwitchingBranch || isArchiving || isArchived
            ? cursorDefaultStyle
            : cursorPointerStyle,
          isArchived && archivedRowStyle,
          isArchiving && archivingRowStyle,
        ]}
        aria-busy={isArchiving || undefined}
        onDoubleClick={handleDoubleClick}
        onMouseEnter={() => {
          if (!hasHovered) setHasHovered(true);
        }}
      >
        <div css={nameContainerStyle}>
          <Tooltip
            disabled={!hasStagedFiles}
            label={t("branches.cta.tooltip.stagedFiles")}
          >
            <Text variant="listMD" css={ellipsisStyle}>
              {branch.name}
            </Text>
          </Tooltip>
          {hasStagedFiles && (
            <Counter
              value=""
              dot
              dotLabel="branch-has-staged-changes"
              css={dotStyle}
            />
          )}
          <div css={tagsContainerStyle}>
            {isDefault && (
              <Tag label={t("default")} color="neutral" size="sm" />
            )}
            {isCurrent && <Tag label={t("selected")} color="blue" size="sm" />}
            {isArchived && (
              <Tag label={t("branches.archived")} color="neutral" size="sm" />
            )}
            {isArchiving && (
              <Tag label={t("branches.archiving")} color="neutral" size="sm" />
            )}
          </div>
        </div>
        <div css={branchItemUserStyle}>
          <UserAvatar
            rootCss={avatarStyle}
            userName={creatorName}
            avatarColor={getAvatarColor(branch["creator"])}
            avatarProps={avatarProps}
          />
          <Text variant="listMD" css={[branchItemUsernameStyle, ellipsisStyle]}>
            {creatorName}
          </Text>
        </div>
        <div css={locationTagsContainerStyle}>
          {!isArchived &&
          (branch.location === LoreBranchLocation.LOCAL ||
            branch.localRevision) ? (
            <Tag label={t("branches.local")} color="brown" size="sm" />
          ) : null}
          {!isArchived &&
          (branch.location === LoreBranchLocation.REMOTE ||
            branch.remoteRevision) ? (
            <Tag label={t("branches.remote")} color="green" size="sm" />
          ) : null}
        </div>
        {isArchived ? (
          <div css={[branchCtaContainerStyle, archivedCtaStyle]}>
            <Button variant="ghost" size="sm" onClick={handleRestore}>
              {t("branches.restore")}
            </Button>
          </div>
        ) : (
          <div css={branchCtaContainerStyle} inert={isArchiving}>
            <OverridableSlot tag="branch-row.actions" branchName={branch.name}>
              {hasHovered && (
                <BranchListItemCTAConnected
                  branch={branch}
                  branchingDisabled={hasStagedFiles}
                />
              )}
            </OverridableSlot>
          </div>
        )}
      </div>
    );
  },
  (prev, next) =>
    // Stable identity; comparing it prevents a row holding a stale closure.
    prev.onItemDoubleClick === next.onItemDoubleClick &&
    prev.onRestore === next.onRestore &&
    prev.branch.isArchived === next.branch.isArchived &&
    prev.branch.id === next.branch.id &&
    prev.isFirst === next.isFirst &&
    prev.isLast === next.isLast &&
    prev.isCurrent === next.isCurrent &&
    prev.isDefault === next.isDefault &&
    prev.hasStagedFiles === next.hasStagedFiles &&
    prev.isSwitchingBranch === next.isSwitchingBranch &&
    prev.isArchiving === next.isArchiving &&
    prev.isLocalOnly === next.isLocalOnly &&
    prev.localIdentity === next.localIdentity &&
    prev.branch.creator === next.branch.creator &&
    prev.branch.localRevision === next.branch.localRevision &&
    prev.branch.remoteRevision === next.branch.remoteRevision &&
    prev.branch["creator-username"] === next.branch["creator-username"]
);
