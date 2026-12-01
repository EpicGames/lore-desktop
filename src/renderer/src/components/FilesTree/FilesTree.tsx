// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  ArrowUpLeftArrowDownRightCollideIcon,
  Button,
  CheckIcon,
  Checkbox,
  ChevronDownIcon,
  ChevronRightIcon,
  CloudArrowDownIcon,
  Counter,
  CubeIcon,
  DotSquareIcon,
  FileIcon,
  FolderIcon,
  FolderOpenIcon,
  LinkIcon,
  MinusSquareIcon,
  PlusSquareIcon,
  Tag,
  Text,
  themeVars,
  Tooltip,
} from "@epicgames/eds-react";
import { LoreFileAction } from "@lore-vcs/sdk/types/enums";
import { spacing } from "@renderer/theme/spacing";
import { ellipsisStyle } from "@renderer/theme/styles";
import { splitOutOfViewNodes } from "@renderer/utils/splitOutOfViewNodes";
import { STABLE_EMPTY_OBJECT } from "@renderer/utils/stableReferences";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  contextMenuAttributeName,
  contextMenuIsNestedRepositoryAttributeName,
  contextMenuNodeTypeAttributeName,
} from "../connected/FilesTreeContextMenuConnected";
import { OverridableSlot } from "../plugins/OverridableSlot";

import type { CssProps } from "@renderer/theme/styles";
import type { FsNode, FsNodeType } from "@shared/fs";
import type { CSSProperties, RefObject } from "react";

const fileTreeWrapperStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  userSelect: "none",
  flexGrow: 0,
  flexShrink: 0,
  width: "100%",
  paddingLeft: spacing(6),
};

const fileTreeIconWrapperStyle: CssProps = {
  width: "32px",
  textAlign: "right",
  display: "inline-block",
  flexShrink: 0,
};

const fileTreeFolderIconStyle: CssProps = {
  color: themeVars.color.foreground.accent,
};

const fileTreeCounterStyle: CssProps = {
  marginLeft: spacing(),
  display: "inline-block",
};

const statusColors: Record<LoreFileAction, string> = {
  [LoreFileAction.ADD]: themeVars.color.foreground.success,
  [LoreFileAction.COPY]: themeVars.color.foreground.success,
  [LoreFileAction.DELETE]: themeVars.color.foreground.critical,
  [LoreFileAction.KEEP]: themeVars.color.foreground.onWarning.secondary,
  [LoreFileAction.MOVE]: themeVars.color.foreground.success,
};

const statusIcons: Record<LoreFileAction, React.ReactElement> = {
  [LoreFileAction.ADD]: <PlusSquareIcon size={16} />,
  [LoreFileAction.COPY]: <PlusSquareIcon size={16} />,
  [LoreFileAction.DELETE]: <MinusSquareIcon size={16} />,
  [LoreFileAction.KEEP]: <DotSquareIcon size={16} />,
  [LoreFileAction.MOVE]: <PlusSquareIcon size={16} />,
};

const iconDirClosed = (
  <>
    <ChevronRightIcon size={16} />
    <FolderIcon size={16} css={fileTreeFolderIconStyle} />
  </>
);

const iconDirOpenDefault = (
  <>
    <ChevronDownIcon size={16} />
    <FolderOpenIcon size={16} css={fileTreeFolderIconStyle} />
  </>
);

const iconDirOpenSelected = (
  <>
    <ChevronDownIcon size={16} />
    <FolderOpenIcon size={16} />
  </>
);

const iconFile = <FileIcon size={16} />;
const iconSymlink = <LinkIcon size={16} />;

const icons: Record<FsNodeType, React.ReactElement> = {
  directory: iconDirClosed,
  file: iconFile,
  symlink: iconSymlink,
  other: iconFile,
};

const getNodeIcon = (
  type: FsNodeType,
  symlinkTargetType: FsNode["symlinkTargetType"],
  isExpandable: boolean,
  isFetched: boolean | undefined,
  isOpen: boolean,
  isSelected: boolean
): React.ReactElement => {
  if (type === "symlink" && symlinkTargetType === "file") return iconFile;

  if (isExpandable && isFetched && isOpen) {
    return isSelected ? iconDirOpenSelected : iconDirOpenDefault;
  }

  if (isExpandable) return iconDirClosed;

  return icons[type];
};

const fileTreeItemStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(),
  cursor: "pointer",
  padding: spacing(0.5, 1),
  borderRadius: themeVars.size.borderRadius[5],
};

const fileTreeItemTextStyle: CssProps = {
  margin: 0,
  padding: 0,
  lineHeight: 1.2,
};

const fileTreeItemTextSelectedStyle: CssProps = {
  color: themeVars.color.foreground.inverse,
};

const fileTreeEmptyItemWrapperStyle: CssProps = {
  paddingLeft: spacing(2),
};

const fileTreeEmptyItemStyle: CssProps = {
  display: "flex",
  width: "100%",
  alignItems: "center",
  padding: spacing(1, 2),
};

const fileTreeActionsStyle: CssProps = {
  marginLeft: "auto",
  display: "flex",
  alignItems: "center",
  gap: spacing(),
  flexShrink: 0,
};

const fileTreeStatusIconStyle: CssProps = {
  flexShrink: 0,
  display: "flex",
  alignItems: "center",
  gap: spacing(),
};

const fileTreeSymlinkBadgeStyle: CssProps = {
  display: "flex",
  alignItems: "center",
};

const fileTreeNestedRepositoryBadgeStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  flexShrink: 0,
};

const fileTreeConflictIconStyle: CssProps = {
  color: themeVars.color.foreground.warning,
};

const fileTreeConflictResolvedIconStyle: CssProps = {
  color: themeVars.color.foreground.success,
};

const fileTreeItemSelectedStyle: CssProps = {
  background: themeVars.color.foreground.accent,
  color: themeVars.color.foreground.inverse,
};

const fileTreeItemHoverStyle: CssProps = {
  "&:hover": {
    background: themeVars.color.background.fill.subtle.hover,
  },
};

// Dims ignored, unselected rows (text + icons) via the EDS disabled-opacity
// token. Selected style overrides it via array-composition order.
const fileTreeItemIgnoredStyle: CssProps = {
  opacity: themeVars.opacity.disabled,
};

const fileTreeAddToViewButtonStyle: CssProps = {
  flexShrink: 0,
};

const fileTreeOutOfViewBadgeStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  flexShrink: 0,
  color: themeVars.color.foreground.secondary,
};

const fileTreeHiddenChildrenStyle: CssProps = {
  color: themeVars.color.foreground.secondary,
};

const noPaddingStyle: CSSProperties = { paddingLeft: 0 };
const inheritedColorStyle: CSSProperties = { color: "inherit" };

const loadingStyle: CSSProperties = {
  paddingLeft: 0,
  opacity: 0.5,
  pointerEvents: "none",
};

const noOpCallback = (e: React.MouseEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

type FilesTreeNodeProps = {
  node: FsNode;
  level?: number;
  selectedFilePath?: string | null;
  multiSelectedFilePaths?: ReadonlySet<string>;
  selectable?: boolean;
  selectionDisabled?: boolean;
  expandedByDefault?: boolean;
  showOutOfView?: boolean;
  openedFolders: RefObject<Record<string, boolean>>;
  onFileClick: (node: FsNode) => void;
  onDirectoryClick?: (node: FsNode, willOpen: boolean) => void;
  onSelectedClick?: (node: FsNode, selected: boolean) => void;
  onFileMultiSelect?: (node: FsNode, event: React.MouseEvent) => void;
  onFileDoubleClick?: (node: FsNode) => void;
  // Out-of-view file card's "Add to view" action. Folders aren't offered
  // this — widening a whole folder goes through the switch dialog.
  onAddToView?: (node: FsNode) => void;
  // True while any Add-to-view request is in flight; only one can run at a
  // time (FilesTreeConnected), so every row's button disables together.
  isAddingToView?: boolean;
};

const FilesTreeNode = memo(
  ({
    node,
    level = 0,
    selectedFilePath = null,
    multiSelectedFilePaths,
    selectable = false,
    selectionDisabled = false,
    expandedByDefault = false,
    showOutOfView = false,
    openedFolders,
    onFileClick,
    onDirectoryClick,
    onSelectedClick,
    onFileMultiSelect,
    onFileDoubleClick,
    onAddToView,
    isAddingToView = false,
  }: FilesTreeNodeProps) => {
    const { t } = useTranslation();
    const isSymlinkToDir =
      node.type === "symlink" && node.symlinkTargetType === "directory";
    // A nested repository never has children to expand into (readDirTree
    // never recurses past one) - matches isExpandableNode in @shared/fs.
    const isExpandable =
      (node.type === "directory" || isSymlinkToDir) && !node.isNestedRepository;
    const isFetched = node.isFetched;

    const isSelected = selectedFilePath === `/${node.relativePath}`;
    const isMultiSelected =
      multiSelectedFilePaths?.has(`/${node.relativePath}`) ?? false;
    const fullRelativePath = useMemo(
      () => `/${node.relativePath}${isExpandable ? "/" : ""}`,
      [node.relativePath, isExpandable]
    );
    const [isOpen, setIsOpen] = useState<boolean>(
      () =>
        !!(isExpandable && selectedFilePath?.startsWith(fullRelativePath)) ||
        !!(node.children && expandedByDefault)
    );

    useEffect(() => {
      if (isExpandable && isOpen) {
        openedFolders.current[fullRelativePath] = true;
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const symlinkTooltip = useMemo(
      () =>
        node.type === "symlink" && node.symlinkTarget
          ? `${t("filesTree.symlink.tooltip")} → ${node.symlinkTarget}`
          : undefined,
      [node.type, node.symlinkTarget, t]
    );

    const icon = useMemo(
      () =>
        getNodeIcon(
          node.type,
          node.symlinkTargetType,
          isExpandable,
          isFetched,
          isOpen,
          isSelected || isMultiSelected
        ),
      [
        node.type,
        node.symlinkTargetType,
        isExpandable,
        isFetched,
        isOpen,
        isSelected,
        isMultiSelected,
      ]
    );

    const hasConflict = !isExpandable && node.status?.flagConflict;
    const statusAction = !hasConflict ? node.status?.action : null;
    const statusColor =
      statusAction != null ? statusColors[statusAction] : undefined;

    const handleClick = (event: React.MouseEvent) => {
      if (isExpandable) {
        const willOpen = !isOpen;
        setIsOpen(willOpen);
        if (willOpen) {
          openedFolders.current[fullRelativePath] = true;
        } else {
          delete openedFolders.current[fullRelativePath];
        }
        if (willOpen && !isFetched) {
          onDirectoryClick?.(node, true);
        } else if (!willOpen && !isSymlinkToDir) {
          onDirectoryClick?.(node, false);
        }
      } else if (
        onFileMultiSelect &&
        (event.ctrlKey || event.metaKey || event.shiftKey)
      ) {
        onFileMultiSelect(node, event);
      } else {
        onFileClick(node);
      }
    };

    // A nested repository is a directory, so it is not a file to open.
    const handleDoubleClick =
      onFileDoubleClick && !isExpandable && !node.isNestedRepository
        ? () => onFileDoubleClick(node)
        : undefined;

    const rawChildren = useMemo(() => node.children ?? [], [node.children]);
    const { visible: children, hiddenCount: hiddenChildCount } = useMemo(
      () => splitOutOfViewNodes(rawChildren, showOutOfView),
      [rawChildren, showOutOfView]
    );

    // Folders go through the switch dialog, not here; ignored paths
    // (.loreignore) are separate and adding one wouldn't reveal it anyway.
    // isNestedRepository is excluded separately: it's also !isExpandable
    // (never has children to expand into), but it's a directory, not a file.
    const isAddableToView =
      !isExpandable &&
      !node.isNestedRepository &&
      !node.isIgnored &&
      node.isOutOfView &&
      !!onAddToView;

    const handleAddToView = (event: React.MouseEvent) => {
      noOpCallback(event);
      onAddToView?.(node);
    };

    const contextMenuProps = node.isInsideSymlink
      ? undefined
      : {
          [contextMenuAttributeName]: node.fullPath,
          [contextMenuNodeTypeAttributeName]: node.type,
          [contextMenuIsNestedRepositoryAttributeName]: node.isNestedRepository
            ? "true"
            : "false",
        };

    return (
      <div
        css={fileTreeWrapperStyle}
        style={level === 0 ? noPaddingStyle : STABLE_EMPTY_OBJECT}
        {...contextMenuProps}
      >
        <div
          css={[
            fileTreeItemStyle,
            (isSelected || isMultiSelected) && fileTreeItemSelectedStyle,
            fileTreeItemHoverStyle,
            // Dimmed the same way an ignored row is; the cloud badge below
            // is what tells the two apart.
            (node.isIgnored || node.isOutOfView) &&
              !isSelected &&
              !isMultiSelected &&
              fileTreeItemIgnoredStyle,
          ]}
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
        >
          {selectable ? (
            <Checkbox
              aria-label={`Select ${node.name}`}
              onClick={noOpCallback}
              onChange={(checked) => onSelectedClick?.(node, checked)}
              checked={node.isStaged}
              disabled={
                selectionDisabled ||
                (node.status?.flagConflict && !node.isConflictUnresolved)
              }
            />
          ) : null}
          <span
            css={fileTreeIconWrapperStyle}
            style={isSelected ? inheritedColorStyle : undefined}
          >
            {icon}
          </span>
          <Text
            css={[
              fileTreeItemTextStyle,
              (isSelected || isMultiSelected) && fileTreeItemTextSelectedStyle,
              ellipsisStyle,
            ]}
            variant="paragraphMD"
          >
            {node.name}
          </Text>
          {node.hasStatusChanges && node.type === "directory" ? (
            <Counter
              css={fileTreeCounterStyle}
              dot
              dotLabel={t("filesTree.files.contains-changes")}
              value={0}
            />
          ) : null}
          <div css={fileTreeActionsStyle}>
            <OverridableSlot
              tag="file-row.actions"
              filePath={node.relativePath}
              nodeType={node.type}
            >
              {node.type === "symlink" ||
              node.isNestedRepository ||
              hasConflict ||
              statusAction != null ? (
                <div css={fileTreeStatusIconStyle}>
                  {node.type === "symlink" ? (
                    <span
                      title={symlinkTooltip}
                      css={fileTreeSymlinkBadgeStyle}
                    >
                      <LinkIcon size={16} />
                    </span>
                  ) : null}
                  {node.isNestedRepository ? (
                    <Tooltip label={t("filesTree.nestedRepository.tooltip")}>
                      <span css={fileTreeNestedRepositoryBadgeStyle}>
                        {/* as="span": AttributeContextMenu's right-click
                        row marker repaints every descendant div grey while
                        open — a div here would lose this badge's color. */}
                        <Tag
                          as="span"
                          size="sm"
                          color="neutral"
                          emphasis="high"
                          icon={<CubeIcon size={12} />}
                          label={t("filesTree.nestedRepository.badge")}
                        />
                      </span>
                    </Tooltip>
                  ) : null}
                  {hasConflict ? (
                    !node.isConflictUnresolved ? (
                      <CheckIcon
                        size={16}
                        css={
                          !isSelected
                            ? fileTreeConflictResolvedIconStyle
                            : STABLE_EMPTY_OBJECT
                        }
                        style={
                          isSelected ? inheritedColorStyle : STABLE_EMPTY_OBJECT
                        }
                      />
                    ) : (
                      <ArrowUpLeftArrowDownRightCollideIcon
                        size={16}
                        css={
                          !isSelected
                            ? fileTreeConflictIconStyle
                            : STABLE_EMPTY_OBJECT
                        }
                        style={
                          isSelected ? inheritedColorStyle : STABLE_EMPTY_OBJECT
                        }
                      />
                    )
                  ) : statusAction != null ? (
                    <span
                      style={{ color: isSelected ? "inherit" : statusColor }}
                    >
                      {statusIcons[statusAction]}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </OverridableSlot>
            {isAddableToView ? (
              <Button
                css={fileTreeAddToViewButtonStyle}
                size="sm"
                variant="ghost"
                disabled={isAddingToView}
                aria-label={t("filesTree.outOfView.addToViewAriaLabel", {
                  name: node.name,
                })}
                onClick={handleAddToView}
              >
                {t("filesTree.outOfView.addToView")}
              </Button>
            ) : null}
            {node.isDirectlyOutOfView ? (
              <Tooltip label={t("filesTree.outOfView.notInViewTooltip")}>
                <span
                  css={fileTreeOutOfViewBadgeStyle}
                  data-testid="out-of-view-badge"
                >
                  <CloudArrowDownIcon size={16} />
                </span>
              </Tooltip>
            ) : null}
          </div>
        </div>

        {isExpandable && isOpen && (
          <>
            {isFetched ? (
              children.length ? (
                children.map((child) => (
                  <FilesTreeNode
                    key={child.fullPath}
                    node={child}
                    level={level + 1}
                    selectedFilePath={selectedFilePath}
                    multiSelectedFilePaths={multiSelectedFilePaths}
                    selectable={selectable}
                    selectionDisabled={selectionDisabled}
                    showOutOfView={showOutOfView}
                    openedFolders={openedFolders}
                    onFileClick={onFileClick}
                    onDirectoryClick={onDirectoryClick}
                    onSelectedClick={onSelectedClick}
                    onFileMultiSelect={onFileMultiSelect}
                    onFileDoubleClick={onFileDoubleClick}
                    onAddToView={onAddToView}
                    isAddingToView={isAddingToView}
                    expandedByDefault={expandedByDefault}
                  />
                ))
              ) : rawChildren.length > 0 ? (
                // Every child is out of view and the toggle is off — not
                // genuinely empty, just fully hidden (ref 25652).
                <div css={fileTreeEmptyItemWrapperStyle}>
                  <div css={fileTreeEmptyItemStyle}>
                    <span css={fileTreeIconWrapperStyle} />
                    <Text
                      css={[fileTreeItemTextStyle, fileTreeHiddenChildrenStyle]}
                      variant="paragraphMD"
                    >
                      {t("filesTree.outOfView.hiddenChildren", {
                        count: hiddenChildCount,
                      })}
                    </Text>
                  </div>
                </div>
              ) : (
                <div css={fileTreeEmptyItemWrapperStyle}>
                  <div css={fileTreeEmptyItemStyle}>
                    <span css={fileTreeIconWrapperStyle} />
                    <Text css={fileTreeItemTextStyle} variant="paragraphMD">
                      {t("filesTree.folder.empty")}
                    </Text>
                  </div>
                </div>
              )
            ) : null}
          </>
        )}
      </div>
    );
  },
  (prev, next) => {
    // Producers depend on primitives, so these identities are stable; comparing
    // them stops a row keeping a stale closure after a branch switch.
    if (prev.onFileClick !== next.onFileClick) return false;
    if (prev.onDirectoryClick !== next.onDirectoryClick) return false;
    if (prev.onSelectedClick !== next.onSelectedClick) return false;
    if (prev.onFileMultiSelect !== next.onFileMultiSelect) return false;
    if (prev.onFileDoubleClick !== next.onFileDoubleClick) return false;
    if (prev.onAddToView !== next.onAddToView) return false;
    if (prev.selectionDisabled !== next.selectionDisabled) return false;
    if ((prev.showOutOfView ?? false) !== (next.showOutOfView ?? false))
      return false;
    if (prev.node.children !== next.node.children) return false;
    if (prev.node.fullPath !== next.node.fullPath) return false;
    if (prev.node.type !== next.node.type) return false;
    if (prev.node.isFetched !== next.node.isFetched) return false;
    if (prev.node.status?.action !== next.node.status?.action) return false;
    if (prev.node.status?.flagConflict !== next.node.status?.flagConflict)
      return false;
    if (prev.node.isConflictUnresolved !== next.node.isConflictUnresolved)
      return false;
    if (prev.node.hasStatusChanges !== next.node.hasStatusChanges) return false;
    if (prev.node.isStaged !== next.node.isStaged) return false;
    if (prev.node.isIgnored !== next.node.isIgnored) return false;
    if (prev.node.isOutOfView !== next.node.isOutOfView) return false;
    if (prev.node.isDirectlyOutOfView !== next.node.isDirectlyOutOfView)
      return false;
    if (prev.node.symlinkTargetType !== next.node.symlinkTargetType)
      return false;
    if (prev.node.isNestedRepository !== next.node.isNestedRepository)
      return false;

    const wasSelected =
      prev.selectedFilePath?.startsWith(`/${prev.node.relativePath}`) ?? false;
    const isSelected =
      next.selectedFilePath?.startsWith(`/${next.node.relativePath}`) ?? false;
    const hasSelectedChanged = prev.selectedFilePath !== prev.node.relativePath;
    if (
      wasSelected !== isSelected ||
      (wasSelected && isSelected && hasSelectedChanged)
    ) {
      return false;
    }

    const nodePath = `/${next.node.relativePath}`;
    const wasMultiSelected =
      prev.multiSelectedFilePaths?.has(nodePath) ?? false;
    const isMultiSelected = next.multiSelectedFilePaths?.has(nodePath) ?? false;
    if (wasMultiSelected !== isMultiSelected) return false;

    if ((prev.isAddingToView ?? false) !== (next.isAddingToView ?? false))
      return false;

    return true;
  }
);

export interface FilesTreeProps {
  tree: FsNode[];
  selectedFilePath?: string | null;
  multiSelectedFilePaths?: ReadonlySet<string>;
  selectable?: boolean;
  // Locks only the staging checkboxes; rows stay clickable for preview.
  selectionDisabled?: boolean;
  expandedByDefault?: boolean;
  isLoading?: boolean;
  // Out-of-view rows are hidden by default (ref 25652); this shows them
  // dimmed instead, same as an ignored row.
  showOutOfView?: boolean;
  onFileClick: (node: FsNode) => void;
  onDirectoryClick?: (node: FsNode, willOpen: boolean) => void;
  onSelectedClick?: (node: FsNode, selected: boolean) => void;
  onFileMultiSelect?: (node: FsNode, event: React.MouseEvent) => void;
  onFileDoubleClick?: (node: FsNode) => void;
  // Out-of-view file card's "Add to view" action.
  onAddToView?: (node: FsNode) => void;
  // True while any Add-to-view request is in flight (only one runs at a time).
  isAddingToView?: boolean;
}

export const FilesTree = ({
  tree,
  selectedFilePath,
  multiSelectedFilePaths,
  selectable = false,
  selectionDisabled = false,
  expandedByDefault = false,
  isLoading = false,
  showOutOfView = false,
  onFileClick,
  onDirectoryClick,
  onSelectedClick,
  onFileMultiSelect,
  onFileDoubleClick,
  onAddToView,
  isAddingToView = false,
}: FilesTreeProps) => {
  const openedFolders = useRef<Record<string, boolean>>(Object.create(null));
  const { t } = useTranslation();

  const { visible, hiddenCount } = useMemo(
    () => splitOutOfViewNodes(tree, showOutOfView),
    [tree, showOutOfView]
  );

  return (
    <div
      css={fileTreeWrapperStyle}
      style={isLoading ? loadingStyle : noPaddingStyle}
    >
      {visible.length === 0 && tree.length > 0 ? (
        // Every root-level entry is out of view and the toggle is off — the
        // empty-view case (ref 25652), not a genuinely empty repository.
        <div css={fileTreeEmptyItemWrapperStyle}>
          <div css={fileTreeEmptyItemStyle}>
            <span css={fileTreeIconWrapperStyle} />
            <Text
              css={[fileTreeItemTextStyle, fileTreeHiddenChildrenStyle]}
              variant="paragraphMD"
            >
              {t("filesTree.outOfView.hiddenChildren", { count: hiddenCount })}
            </Text>
          </div>
        </div>
      ) : (
        visible.map((n) => (
          <FilesTreeNode
            key={n.fullPath}
            node={n}
            selectedFilePath={selectedFilePath}
            multiSelectedFilePaths={multiSelectedFilePaths}
            showOutOfView={showOutOfView}
            openedFolders={openedFolders}
            onFileClick={onFileClick}
            onDirectoryClick={onDirectoryClick}
            onSelectedClick={onSelectedClick}
            onFileMultiSelect={onFileMultiSelect}
            onFileDoubleClick={onFileDoubleClick}
            onAddToView={onAddToView}
            isAddingToView={isAddingToView}
            selectable={selectable}
            selectionDisabled={selectionDisabled}
            expandedByDefault={expandedByDefault}
          />
        ))
      )}
    </div>
  );
};
