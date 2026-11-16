// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Revision details popover shown when a graph node is clicked (via the
// visualizer's onMenuTrigger). Uses plain divs + themeVars (no EDS Box) and
// the plugin's own i18n instance; the sync action is delegated to the page
// via onSyncToRevision instead of a direct ipcProvider.send.

import { Text, themeVars } from "@epicgames/eds-react";
import { selectLocale } from "@lore-vcs/branch-visualizer";
import {
  useCallback,
  useMemo,
  useRef,
  type CSSProperties,
  type JSX,
} from "react";
import { useSelector } from "react-redux";

import { ContextMenuItem } from "./ContextMenuItem";
import { menuContainerStyle } from "./menuChrome";
import { MenuSectionHeader } from "./MenuSectionHeader";
import { RewindIcon } from "./RewindIcon";
import { useBranchExplorerTranslation } from "../i18n";
import { useEscapeToClose } from "../lib/useEscapeToClose";
import { useFocusTrap } from "../lib/useFocusTrap";

import type { NodeClickContext } from "@lore-vcs/branch-visualizer";

const containerStyle = menuContainerStyle(345);

const titleRowStyle: CSSProperties = {
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  gap: 4,
  width: "100%",
  marginBottom: 8,
};

const avatarStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: 18,
  height: 18,
  borderRadius: 16,
  fontSize: "0.75rem",
  fontWeight: 400,
  flexShrink: 0,
  color: themeVars.color.foreground.primary,
};

// No fontSize/fontWeight here: an inline style outranks the class behind
// Text's uiMDBold variant, which is what supplies the reference's 14px bold.
const usernameStyle: CSSProperties = {
  lineHeight: 1.5,
  color: themeVars.color.foreground.primary,
};

const contentStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  rowGap: 2,
  paddingLeft: 22,
  width: "100%",
  marginBottom: 4,
  boxSizing: "border-box",
};

const metaStyle: CSSProperties = {
  fontSize: "0.75rem",
  lineHeight: 1.4,
  color: themeVars.color.foreground.secondary,
  width: "100%",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const messageStyle: CSSProperties = {
  marginTop: 6,
  fontSize: "0.75rem",
  lineHeight: 1.5,
  color: themeVars.color.foreground.primary,
  maxHeight: 54,
  overflow: "hidden",
};

const actionsStyle: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  paddingTop: 4,
  paddingLeft: 12,
  width: "100%",
  gap: 2,
  boxSizing: "border-box",
};

// The reference's field set, not toLocaleString(): "Aug 05, 2026, 4:08 PM"
// rather than "8/5/2026, 4:08:12 PM". Seconds and a numeric month are noise in
// a popover this narrow.
const TIMESTAMP_FORMAT: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "2-digit",
  year: "numeric",
  hour: "numeric",
  minute: "numeric",
  hour12: true,
};

// Module-level, so the unknown-time copy is passed in rather than read from the
// i18n instance here.
function formatTimestamp(
  ts: number | undefined,
  locale: string,
  unknownTime: string
): string {
  if (!ts) return unknownTime;
  const d = new Date(ts);
  return Number.isNaN(d.getTime())
    ? unknownTime
    : new Intl.DateTimeFormat(locale, TIMESTAMP_FORMAT).format(d);
}

// Everything repository.syncToRevision needs, so the host resolves nothing
// itself: its fallback lookup throws for revisions it never loaded, which is
// common for other branches' revisions the graph has.
export interface SyncToRevisionRequest {
  readonly revision: string;
  readonly revisionNumber: number;
  readonly title: string;
  readonly branchId: string;
}

// The host's deriveRevisionTitle rule. Its merge/revert/cherry-pick fallbacks
// are already applied: the host fills an empty message with that title before
// a revision reaches the plugin.
function firstLine(message: string | undefined): string {
  return message?.match(/^[^\r\n]*/)?.[0] ?? "";
}

export interface RevisionContextMenuProps {
  readonly context: NodeClickContext;
  readonly onClose: () => void;
  // Whether the host's branch list holds the node's branch. The host refuses a
  // sync to any other branch, since it could not switch there first.
  readonly canSyncBranch: boolean;
  readonly onSyncToRevision: (request: SyncToRevisionRequest) => void;
}

export function RevisionContextMenu({
  context,
  onClose,
  canSyncBranch,
  onSyncToRevision,
}: RevisionContextMenuProps): JSX.Element {
  const { revision, displayInfo, branchDetails } = context;
  const { author, branch } = displayInfo;
  const { t } = useBranchExplorerTranslation();
  const ref = useRef<HTMLDivElement>(null);
  // Resolves through the portal: the element is created in the page's
  // onMenuTrigger but rendered inside the visualizer's <Provider>, and React
  // context follows tree position rather than creation site.
  const locale = useSelector(selectLocale);

  useEscapeToClose(onClose);
  useFocusTrap(ref);

  const message =
    revision.metadata?.message?.trim() || t("revisionMenu.noMessage");
  const timestamp = formatTimestamp(
    revision.metadata?.timestamp,
    locale,
    t("revisionMenu.unknownTime")
  );
  const revisionLabel = branchDetails.isPersonalBranch
    ? t("revisionMenu.backup")
    : t("revisionMenu.revision");
  const revisionLine = t("revisionMenu.revisionAt", {
    label: revisionLabel,
    number: revision.revisionNumber,
    timestamp,
  });

  // Any branch, as on the host's Revisions page: the host switches to the
  // node's branch before syncing. Not on an archived lane, which has no branch
  // left to switch to.
  const showSync =
    canSyncBranch &&
    !branchDetails.isRevealedArchived &&
    !branchDetails.isSyncedRevision;
  const syncLabel = branchDetails.isPersonalBranch
    ? t("revisionMenu.loadBackup")
    : t("revisionMenu.syncToRevision");
  const actionsHeader = branchDetails.isPersonalBranch
    ? t("revisionMenu.backupActions")
    : t("revisionMenu.revisionActions");

  const handleSync = useCallback(() => {
    onSyncToRevision({
      revision: revision.revision,
      revisionNumber: revision.revisionNumber,
      title: firstLine(revision.metadata?.message),
      branchId: branch.id,
    });
    onClose();
  }, [onSyncToRevision, revision, branch.id, onClose]);

  const avatar = useMemo(
    () => ({ ...avatarStyle, backgroundColor: author.avatarColor }),
    [author.avatarColor]
  );

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={t("revisionMenu.ariaLabel")}
      style={containerStyle}
    >
      <div style={titleRowStyle}>
        <div style={avatar}>{author.initial}</div>
        <Text variant="uiMDBold" style={usernameStyle}>
          {author.name}
        </Text>
      </div>

      <div style={contentStyle}>
        <div style={metaStyle} title={branch.name}>
          {branch.name}
        </div>
        <div style={metaStyle} title={revisionLine}>
          {revisionLine}
        </div>
        <div style={messageStyle}>{message}</div>
      </div>

      {showSync ? (
        <div role="menu" aria-label={actionsHeader} style={actionsStyle}>
          <MenuSectionHeader title={actionsHeader} />
          <ContextMenuItem onClick={handleSync} icon={<RewindIcon />}>
            {syncLabel}
          </ContextMenuItem>
        </div>
      ) : null}
    </div>
  );
}
