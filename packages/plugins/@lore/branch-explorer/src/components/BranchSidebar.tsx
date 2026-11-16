// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ProgressIndicator, Tag, Text, themeVars } from "@epicgames/eds-react";
import CheckIcon from "@epicgames/eds-react/icons/CheckIcon";
import ChevronDownIcon from "@epicgames/eds-react/icons/ChevronDownIcon";
import ChevronRightIcon from "@epicgames/eds-react/icons/ChevronRightIcon";
import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
  type MouseEvent as ReactMouseEvent,
} from "react";

import { useBranchExplorerTranslation } from "../i18n";
import { BranchContextMenu } from "./BranchContextMenu";
import {
  buildBranchTree,
  type BranchInfo,
  type BranchTreeNode,
  type UsersById,
} from "./buildBranchTree";

// EDS has no Tree primitive; this is a hand-rolled disclosure tree. `expanded`
// holds only explicit user toggles; a missing entry defaults to open for the
// top level and the current branch's ancestors, so async branches still open.

const ROW_PADDING_Y = 4;
const ROW_PADDING_X = 8;
const ROW_INDENT_PER_DEPTH = 16;
const ROW_GAP = 2;
const TWISTY_WIDTH = 16;
const BADGE_GAP = 8;

// Accent is reserved for the selected/focused row; right-click greys the
// row, matching the host file tree.
const HOVER_BACKGROUND = themeVars.color.background.fill.subtle.hover;
const SELECTED_BACKGROUND = themeVars.color.foreground.accent;
const SELECTED_TEXT = themeVars.color.foreground.inverse;
const SELECTED_HOVER_TEXT = themeVars.color.foreground.primary;
const HOVER_BORDER = themeVars.color.foreground.secondary;
const SELECTED_TAG_BORDER = themeVars.color.neutral[300];
const CONTEXT_BACKGROUND = themeVars.color.neutral[400];

const listStyle: CSSProperties = {
  listStyle: "none",
  margin: 0,
  padding: "4px 0",
};

const nestedListStyle: CSSProperties = {
  listStyle: "none",
  margin: 0,
  padding: 0,
};

const emptyContainerStyle: CSSProperties = { padding: "8px 16px" };

const twistyContainerStyle: CSSProperties = {
  width: TWISTY_WIDTH,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};

const twistyButtonStyle: CSSProperties = {
  ...twistyContainerStyle,
  height: TWISTY_WIDTH,
  padding: 0,
  border: "none",
  background: "transparent",
  color: "inherit",
  cursor: "pointer",
};

// Clusters the label + badges on the left and lets the label truncate
// with ellipsis while the badges keep their size.
const labelClusterStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: BADGE_GAP,
  flex: 1,
  minWidth: 0,
};

// flexShrink lets the label shrink so ellipsis engages under pressure.
const labelStyle: CSSProperties = { minWidth: 0, flexShrink: 1 };

// Keeps the Tag pill at full size when the label truncates around it.
const defaultBadgeStyle: CSSProperties = { flexShrink: 0 };

// Tick next to the currently checked-out branch.
const tickContainerStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexShrink: 0,
};

const rowBaseStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: ROW_GAP,
  padding: `${ROW_PADDING_Y}px ${ROW_PADDING_X}px`,
  userSelect: "none",
  borderRadius: themeVars.size.borderRadius[5],
};

function isDefaultBranch(node: BranchTreeNode): boolean {
  if (node.kind !== "branch") return false;
  const name = node.branch.name;
  return name === "main" || name === "master";
}

function isCurrentBranch(node: BranchTreeNode): boolean {
  if (node.kind !== "branch") return false;
  return node.branch.isCurrent;
}

// A missing user toggle defaults to open for the top level and for the current
// branch's ancestors.
function isNodeExpanded(
  expanded: Record<string, boolean>,
  revealedKeys: Record<string, true>,
  key: string,
  depth: number
): boolean {
  const userToggle = expanded[key];
  if (userToggle !== undefined) return userToggle;
  return depth === 0 || key in revealedKeys;
}

// Keys from the root down to the branch's parent, or null when the branch has
// no row (e.g. an archived branch, which only ever appears as a group).
function ancestorKeysOf(
  tree: readonly BranchTreeNode[],
  branchId: string
): string[] | null {
  for (const node of tree) {
    if (node.kind === "branch" && node.branch.id === branchId) return [];
    const below = ancestorKeysOf(node.children, branchId);
    if (below) return [node.key, ...below];
  }
  return null;
}

// Ancestor keys of the current branch: without these it stays hidden inside a
// collapsed parent whenever it sits deeper than one level.
function currentBranchAncestorKeys(
  tree: readonly BranchTreeNode[]
): Record<string, true> {
  const keys: Record<string, true> = Object.create(null);
  const visit = (nodes: readonly BranchTreeNode[]): boolean => {
    for (const node of nodes) {
      if (isCurrentBranch(node)) return true;
      if (visit(node.children)) {
        keys[node.key] = true;
        return true;
      }
    }
    return false;
  };
  visit(tree);
  return keys;
}

export interface BranchSidebarProps {
  readonly branches: readonly BranchInfo[];
  // Locally-deleted tombstones; each live orphan nests under an
  // `[Archived] {name}` group instead of surfacing at the root.
  readonly archivedBranches?: readonly BranchInfo[];
  // Optional userId → display name map; passed to buildBranchTree so
  // personal branches render as `<authorName>+<last4>`. An empty/missing
  // map degrades to raw branch names.
  readonly usersById?: UsersById;
  readonly busyBranchId?: string | null;
  // Owned by the page so a graph label click can move it too; may name a
  // branch with no row (a revealed archived lane), which highlights nothing.
  readonly selectedBranchId?: string | null;
  readonly onSelectBranch?: (branchId: string) => void;
  // Set when a selection comes from outside the list (the graph): the row is
  // expanded into existence and scrolled into view once per new seq.
  readonly revealRequest?: BranchRevealRequest | null;
  readonly onFocusBranch?: (branch: BranchInfo) => void;
  readonly onSwitchBranch?: (branch: BranchInfo) => void;
  readonly onMergeBranch?: (branch: BranchInfo) => void;
  readonly onRequestDelete?: (branch: BranchInfo) => void;
}

export interface BranchRevealRequest {
  readonly branchId: string;
  readonly seq: number;
}

interface MenuState {
  branch: BranchInfo;
  position: { x: number; y: number };
}

export function BranchSidebar({
  branches,
  archivedBranches,
  usersById,
  busyBranchId,
  selectedBranchId = null,
  onSelectBranch,
  revealRequest = null,
  onFocusBranch,
  onSwitchBranch,
  onMergeBranch,
  onRequestDelete,
}: BranchSidebarProps): JSX.Element {
  const { t, i18n } = useBranchExplorerTranslation();
  // buildBranchTree translates the `[Archived]` labels off the plugin's i18n
  // instance, so the language is a real input even though the callback never
  // names it — hence the dep the lint rule can't see.
  const tree = useMemo(
    () => buildBranchTree(branches, usersById, archivedBranches),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [branches, usersById, archivedBranches, i18n.language]
  );
  const revealedKeys = useMemo(() => currentBranchAncestorKeys(tree), [tree]);
  // Undefined when nothing is synced, which hides the merge item.
  const currentBranchName = useMemo(
    () => branches.find((b) => b.isCurrent)?.name,
    [branches]
  );
  // Only explicit user toggles; a missing entry uses the depth default.
  const [expanded, setExpanded] = useState<Record<string, boolean>>(
    Object.create(null)
  );
  const [menu, setMenu] = useState<MenuState | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  // Seq of the last request served, so later renders (branch updates, user
  // toggles) never scroll again.
  const servedRevealSeqRef = useRef<number | null>(null);

  // Layout effect: the scroll lands in the same frame the expanded row mounts.
  // Expanding is a user-style toggle, so it persists like one; the next render
  // re-runs this with the row present.
  useLayoutEffect(() => {
    if (!revealRequest || servedRevealSeqRef.current === revealRequest.seq) {
      return;
    }
    const ancestors = ancestorKeysOf(tree, revealRequest.branchId);
    const collapsed =
      ancestors?.filter(
        (key, depth) => !isNodeExpanded(expanded, revealedKeys, key, depth)
      ) ?? [];
    if (collapsed.length > 0) {
      setExpanded((prev) => {
        const next = { ...prev };
        for (const key of collapsed) next[key] = true;
        return next;
      });
      return;
    }
    servedRevealSeqRef.current = revealRequest.seq;
    if (!ancestors) return;
    // Compared by value rather than built into a selector: ids are not
    // guaranteed selector-safe.
    const rows = listRef.current?.querySelectorAll("[data-branch-row-id]");
    Array.from(rows ?? [])
      .find(
        (row) =>
          row.getAttribute("data-branch-row-id") === revealRequest.branchId
      )
      ?.scrollIntoView({ block: "nearest" });
  }, [revealRequest, tree, expanded, revealedKeys]);

  const handleFocus = useCallback(
    (branch: BranchInfo) => {
      onSelectBranch?.(branch.id);
      onFocusBranch?.(branch);
    },
    [onSelectBranch, onFocusBranch]
  );

  // Switching focuses the branch in the graph, so move the selection highlight
  // with it instead of leaving it on the previously focused row.
  const handleSwitch = useCallback(
    (branch: BranchInfo) => {
      onSelectBranch?.(branch.id);
      onSwitchBranch?.(branch);
    },
    [onSelectBranch, onSwitchBranch]
  );

  // Merge and archive act on the right-clicked branch, so focus it (highlight +
  // graph) first, then run the action behind the dialog.
  const handleMerge = useCallback(
    (branch: BranchInfo) => {
      handleFocus(branch);
      onMergeBranch?.(branch);
    },
    [handleFocus, onMergeBranch]
  );

  const handleArchive = useCallback(
    (branch: BranchInfo) => {
      handleFocus(branch);
      onRequestDelete?.(branch);
    },
    [handleFocus, onRequestDelete]
  );

  const toggle = useCallback((key: string, isExpanded: boolean) => {
    setExpanded((prev) => ({ ...prev, [key]: !isExpanded }));
  }, []);

  const openMenu = useCallback(
    (branch: BranchInfo, position: { x: number; y: number }) => {
      setMenu({ branch, position });
    },
    []
  );
  const closeMenu = useCallback(() => setMenu(null), []);

  if (tree.length === 0) {
    return (
      <div style={emptyContainerStyle}>
        <Text variant="uiSM">{t("sidebar.noBranches")}</Text>
      </div>
    );
  }

  return (
    <>
      <ul style={listStyle} ref={listRef}>
        {tree.map((node) => (
          <BranchTreeItem
            key={node.key}
            node={node}
            depth={0}
            expanded={expanded}
            revealedKeys={revealedKeys}
            busyBranchId={busyBranchId}
            selectedId={selectedBranchId}
            contextMenuBranchId={menu?.branch.id ?? null}
            onToggle={toggle}
            onFocusBranch={handleFocus}
            onSwitchBranch={onSwitchBranch ? handleSwitch : undefined}
            onContextMenu={
              onSwitchBranch || onMergeBranch || onRequestDelete
                ? openMenu
                : undefined
            }
          />
        ))}
      </ul>
      {menu && (onSwitchBranch || onMergeBranch || onRequestDelete) ? (
        <BranchContextMenu
          branch={menu.branch}
          position={menu.position}
          onClose={closeMenu}
          onRequestSwitch={onSwitchBranch ? handleSwitch : undefined}
          onRequestMerge={onMergeBranch ? handleMerge : undefined}
          currentBranchName={currentBranchName}
          onRequestDelete={onRequestDelete ? handleArchive : undefined}
        />
      ) : null}
    </>
  );
}

interface BranchTreeItemProps {
  readonly node: BranchTreeNode;
  readonly depth: number;
  readonly expanded: Record<string, boolean>;
  readonly revealedKeys: Record<string, true>;
  readonly busyBranchId?: string | null;
  readonly selectedId?: string | null;
  readonly contextMenuBranchId?: string | null;
  readonly onToggle: (key: string, isExpanded: boolean) => void;
  readonly onFocusBranch?: (branch: BranchInfo) => void;
  readonly onSwitchBranch?: (branch: BranchInfo) => void;
  readonly onContextMenu?: (
    branch: BranchInfo,
    position: { x: number; y: number }
  ) => void;
}

// Owns the recursion, so it needs the whole `expanded` map and the three id
// props — all of which change identity on any toggle or selection move. Kept
// deliberately cheap (four booleans and an <li>) and NOT memo'd, so the cost of
// that tree-wide re-render stays trivial while BranchTreeRow, which holds the
// actual row chrome, sees only primitives and can memo effectively.
function BranchTreeItem({
  node,
  depth,
  expanded,
  revealedKeys,
  busyBranchId,
  selectedId,
  contextMenuBranchId,
  onToggle,
  onFocusBranch,
  onSwitchBranch,
  onContextMenu,
}: BranchTreeItemProps): JSX.Element {
  const isExpanded = isNodeExpanded(expanded, revealedKeys, node.key, depth);
  const branchId = node.kind === "branch" ? node.branch.id : null;

  return (
    <li>
      <BranchTreeRow
        node={node}
        depth={depth}
        isExpanded={isExpanded}
        isBusy={branchId !== null && branchId === busyBranchId}
        isSelected={branchId !== null && branchId === selectedId}
        isContextTarget={branchId !== null && branchId === contextMenuBranchId}
        onToggle={onToggle}
        onFocusBranch={onFocusBranch}
        onSwitchBranch={onSwitchBranch}
        onContextMenu={onContextMenu}
      />
      {node.children.length > 0 && isExpanded ? (
        <ul style={nestedListStyle}>
          {node.children.map((child) => (
            <BranchTreeItem
              key={child.key}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              revealedKeys={revealedKeys}
              busyBranchId={busyBranchId}
              selectedId={selectedId}
              contextMenuBranchId={contextMenuBranchId}
              onToggle={onToggle}
              onFocusBranch={onFocusBranch}
              onSwitchBranch={onSwitchBranch}
              onContextMenu={onContextMenu}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

interface BranchTreeRowProps {
  readonly node: BranchTreeNode;
  readonly depth: number;
  readonly isExpanded: boolean;
  readonly isBusy: boolean;
  readonly isSelected: boolean;
  readonly isContextTarget: boolean;
  readonly onToggle: (key: string, isExpanded: boolean) => void;
  readonly onFocusBranch?: (branch: BranchInfo) => void;
  readonly onSwitchBranch?: (branch: BranchInfo) => void;
  readonly onContextMenu?: (
    branch: BranchInfo,
    position: { x: number; y: number }
  ) => void;
}

const BranchTreeRow = memo(function BranchTreeRow({
  node,
  depth,
  isExpanded,
  isBusy,
  isSelected,
  isContextTarget,
  onToggle,
  onFocusBranch,
  onSwitchBranch,
  onContextMenu,
}: BranchTreeRowProps): JSX.Element {
  // Called here rather than prop-drilled, so a language change re-renders rows
  // without breaking memo() on an unstable prop.
  const { t } = useBranchExplorerTranslation();
  const hasChildren = node.children.length > 0;
  // Hover lives here rather than on the item: it only affects this row's own
  // chrome, and holding it above the recursion re-rendered every descendant.
  const [hovered, setHovered] = useState(false);

  const handleRowClick = useCallback(() => {
    if (node.kind === "branch") onFocusBranch?.(node.branch);
  }, [node, onFocusBranch]);

  const handleRowDoubleClick = useCallback(() => {
    if (node.kind === "branch") onSwitchBranch?.(node.branch);
  }, [node, onSwitchBranch]);

  const handleContextMenu = useCallback(
    (e: ReactMouseEvent) => {
      if (node.kind !== "branch") return;
      e.preventDefault();
      onContextMenu?.(node.branch, { x: e.clientX, y: e.clientY });
    },
    [node, onContextMenu]
  );

  const handleTwistyClick = useCallback(
    (e: ReactMouseEvent) => {
      e.stopPropagation();
      onToggle(node.key, isExpanded);
    },
    [onToggle, node.key, isExpanded]
  );

  const handleMouseEnter = useCallback(() => setHovered(true), []);
  const handleMouseLeave = useCallback(() => setHovered(false), []);

  const showDefault = isDefaultBranch(node);
  const showTick = isCurrentBranch(node);

  const isBranch = node.kind === "branch";
  const rowStyle = useMemo<CSSProperties>(() => {
    let color: CSSProperties["color"];
    if (isSelected) color = hovered ? SELECTED_HOVER_TEXT : SELECTED_TEXT;
    return {
      ...rowBaseStyle,
      paddingLeft: ROW_PADDING_X + depth * ROW_INDENT_PER_DEPTH,
      cursor: isBranch ? "pointer" : "default",
      // Hover wins over the selected accent (so a selected row drops to the
      // hover fill while hovered); the right-click target greys.
      background: hovered
        ? HOVER_BACKGROUND
        : isContextTarget
          ? CONTEXT_BACKGROUND
          : isSelected
            ? SELECTED_BACKGROUND
            : "transparent",
      color,
    };
  }, [depth, isBranch, isSelected, isContextTarget, hovered]);

  const labelTextStyle = useMemo<CSSProperties>(() => {
    if (!isSelected) return labelStyle;
    return {
      ...labelStyle,
      color: hovered ? SELECTED_HOVER_TEXT : SELECTED_TEXT,
    };
  }, [isSelected, hovered]);

  const defaultTagStyle = useMemo<CSSProperties>(() => {
    if (hovered) {
      return {
        backgroundColor: "transparent",
        border: `1px solid ${HOVER_BORDER}`,
        color: SELECTED_HOVER_TEXT,
      };
    }
    if (isSelected) {
      return {
        backgroundColor: "transparent",
        border: `1px solid ${SELECTED_TAG_BORDER}`,
        color: SELECTED_TEXT,
      };
    }
    return { border: "1px solid transparent" };
  }, [isSelected, hovered]);

  return (
    <div
      role={isBranch ? "button" : undefined}
      aria-expanded={hasChildren ? isExpanded : undefined}
      aria-label={node.label}
      // Personal labels shorten the name to `<author>+<last4>`, so hover shows
      // the real branch name; groups have no branch and show their label.
      title={node.kind === "branch" ? node.branch.name : node.label}
      aria-busy={isBusy || undefined}
      aria-current={isSelected || undefined}
      data-branch-row-id={node.kind === "branch" ? node.branch.id : undefined}
      onClick={handleRowClick}
      onDoubleClick={handleRowDoubleClick}
      onContextMenu={handleContextMenu}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={rowStyle}
    >
      {hasChildren ? (
        <button
          type="button"
          aria-label={t(isExpanded ? "sidebar.collapse" : "sidebar.expand", {
            label: node.label,
          })}
          onClick={handleTwistyClick}
          style={twistyButtonStyle}
        >
          {isExpanded ? (
            <ChevronDownIcon size={12} />
          ) : (
            <ChevronRightIcon size={12} />
          )}
        </button>
      ) : (
        <div aria-hidden style={twistyContainerStyle} />
      )}
      <div style={labelClusterStyle}>
        <Text variant="uiSM" overflow="ellipsis" noWrap style={labelTextStyle}>
          {node.label}
        </Text>
        {showDefault ? (
          <div style={defaultBadgeStyle}>
            <Tag
              label={t("sidebar.defaultTag")}
              color="neutral"
              size="sm"
              style={defaultTagStyle}
            />
          </div>
        ) : null}
        {showTick ? (
          <div
            aria-label={t("sidebar.currentBranchAriaLabel")}
            style={tickContainerStyle}
          >
            <CheckIcon size={14} />
          </div>
        ) : null}
        {isBusy ? (
          <div style={tickContainerStyle}>
            <ProgressIndicator aria-label={t("sidebar.workingAriaLabel")} />
          </div>
        ) : null}
      </div>
    </div>
  );
});
