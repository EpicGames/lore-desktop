// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Lazily-loaded, tri-state checkbox tree for picking view-filter folders.
// Folders only — a view filter is folder-granular, and rendering every file
// in a million-file repo would serve no purpose.
//
// Self-contained rather than a presentational/connected pair: the only Redux
// dependency is dispatch, to lazily fetch each folder on expand.

import {
  ChevronDownIcon,
  ChevronRightIcon,
  FolderIcon,
  Link,
  ProgressIndicator,
  Text,
  themeVars,
} from "@epicgames/eds-react";
import { loreRemoteRevisionTreeListChildren } from "@renderer/state/actions/loreRemoteRevisionTreeListChildren";
import { loreRevisionTreeListChildren } from "@renderer/state/actions/loreRevisionTreeListChildren";
import { useAppDispatch } from "@renderer/state/hooks";
import { spacing } from "@renderer/theme/spacing";
import {
  EMPTY_SELECTIONS,
  getCheckState,
  setCheckState,
} from "@renderer/utils/viewFilterSelection";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { TreeNodeCheckbox } from "../TreeNodeCheckbox";

import type { RemoteTreeEntry } from "@renderer/state/actions/loreRevisionTreeListChildren";
import type { CssProps } from "@renderer/theme/styles";
import type { ViewFilterSelections } from "@renderer/utils/viewFilterSelection";

const ROOT_PATH = "";
const INDENT_PER_DEPTH = 16;

const treeWrapperStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  width: "100%",
};

const rowStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(),
  cursor: "pointer",
  padding: spacing(0.5, 1),
  borderRadius: themeVars.size.borderRadius[5],
  "&:hover": {
    background: themeVars.color.background.fill.subtle.hover,
  },
};

const chevronWrapperStyle: CssProps = {
  width: 16,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};

const folderIconStyle: CssProps = {
  color: themeVars.color.foreground.accent,
  flexShrink: 0,
};

const statusRowStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(),
  padding: spacing(0.5, 1),
};

function indentStyle(depth: number): React.CSSProperties {
  return { paddingLeft: depth * INDENT_PER_DEPTH };
}

interface FetchState {
  // undefined = never fetched; present (possibly empty) = loaded.
  childrenByPath: Record<string, RemoteTreeEntry[] | undefined>;
  loadingPaths: Record<string, true>;
  errorPaths: Record<string, true>;
}

const INITIAL_FETCH_STATE: FetchState = {
  childrenByPath: Object.create(null),
  loadingPaths: Object.create(null),
  errorPaths: Object.create(null),
};

// Keyed by user-controlled folder names (e.g. "constructor", "toString") —
// `{ ...record }` loses the null prototype and lets such a name collide
// with Object.prototype, so every update goes through these instead.
function withNullProtoEntry<T>(
  record: Record<string, T>,
  key: string,
  value: T
): Record<string, T> {
  return Object.assign(Object.create(null), record, { [key]: value });
}

function withoutNullProtoEntry<T>(
  record: Record<string, T>,
  key: string
): Record<string, T> {
  const next: Record<string, T> = Object.assign(Object.create(null), record);
  delete next[key];
  return next;
}

interface ViewFilterTreeNodeProps {
  entry: RemoteTreeEntry;
  path: string;
  depth: number;
  fetchState: FetchState;
  expandedPaths: Record<string, boolean>;
  selections: ViewFilterSelections;
  readOnly: boolean;
  onToggleExpand: (path: string, nodeId: number) => void;
  onToggleSelection: (path: string, checked: boolean) => void;
  onRetry: (path: string, nodeId: number) => void;
}

const ViewFilterTreeNode = memo(function ViewFilterTreeNode({
  entry,
  path,
  depth,
  fetchState,
  expandedPaths,
  selections,
  readOnly,
  onToggleExpand,
  onToggleSelection,
  onRetry,
}: ViewFilterTreeNodeProps) {
  const { t } = useTranslation();
  const isExpanded = expandedPaths[path] ?? false;
  const isLoading = Boolean(fetchState.loadingPaths[path]);
  const hasError = Boolean(fetchState.errorPaths[path]);
  const children = fetchState.childrenByPath[path];
  const checkState = getCheckState(selections, path);

  const handleRowClick = useCallback(() => {
    onToggleExpand(path, entry.nodeId);
  }, [onToggleExpand, path, entry.nodeId]);

  const handleCheckboxChange = useCallback(
    (checked: boolean) => {
      onToggleSelection(path, checked);
    },
    [onToggleSelection, path]
  );

  // A dedicated reload, not onToggleExpand: this row is only shown while
  // already expanded, so reusing the toggle handler here would collapse it
  // instead of retrying the fetch.
  const handleRetry = useCallback(() => {
    onRetry(path, entry.nodeId);
  }, [onRetry, path, entry.nodeId]);

  return (
    <div css={treeWrapperStyle}>
      <div css={rowStyle} style={indentStyle(depth)} onClick={handleRowClick}>
        <span css={chevronWrapperStyle}>
          {isExpanded ? (
            <ChevronDownIcon size={16} />
          ) : (
            <ChevronRightIcon size={16} />
          )}
        </span>
        <TreeNodeCheckbox
          aria-label={t("viewFilterTree.checkbox.ariaLabel", {
            name: entry.name,
          })}
          checked={checkState}
          onChange={handleCheckboxChange}
          disabled={readOnly}
        />
        <FolderIcon size={16} css={folderIconStyle} />
        <Text variant="paragraphMD">{entry.name}</Text>
      </div>

      {isExpanded && (
        <>
          {isLoading ? (
            <div css={statusRowStyle} style={indentStyle(depth + 1)}>
              <ProgressIndicator aria-label={t("viewFilterTree.loading")} />
              <Text variant="paragraphMD">{t("viewFilterTree.loading")}</Text>
            </div>
          ) : hasError ? (
            <div css={statusRowStyle} style={indentStyle(depth + 1)}>
              <Text variant="paragraphMD">{t("viewFilterTree.loadError")}</Text>
              <Link onClick={handleRetry}>
                {t("viewFilterTree.loadError.retry")}
              </Link>
            </div>
          ) : children && children.length === 0 ? (
            <div css={statusRowStyle} style={indentStyle(depth + 1)}>
              <Text variant="paragraphMD">
                {t("viewFilterTree.folder.empty")}
              </Text>
            </div>
          ) : (
            children?.map((child) => (
              <ViewFilterTreeNode
                key={child.nodeId}
                entry={child}
                path={`${path}/${child.name}`}
                depth={depth + 1}
                fetchState={fetchState}
                expandedPaths={expandedPaths}
                selections={selections}
                readOnly={readOnly}
                onToggleExpand={onToggleExpand}
                onToggleSelection={onToggleSelection}
                onRetry={onRetry}
              />
            ))
          )}
        </>
      )}
    </div>
  );
});

// Local reads an existing working copy's tree; remote reads a server's tree
// before any clone exists (the clone dialog's "Choose folders..."). Same
// tri-state tree either way — only which thunk lists children differs.
export type ViewFilterTreeSource =
  | { readonly kind: "local"; readonly repositoryPath: string }
  | { readonly kind: "remote"; readonly remoteUrl: string };

export interface ViewFilterTreeProps {
  readonly source: ViewFilterTreeSource;
  readonly repository: string;
  readonly revision: string;
  readonly onSelectionChange?: (selections: ViewFilterSelections) => void;
  // Ticks the tree starts from (e.g. the repository's current view).
  // Defaults to EMPTY_SELECTIONS (Everything).
  readonly initialSelections?: ViewFilterSelections;
  // Disables every checkbox without touching fetch/expand state — for a
  // view the tri-state model can't represent ("Custom view: n rules").
  readonly readOnly?: boolean;
  // Bumping this re-seeds `selections` from `initialSelections` without a
  // repository/revision change (e.g. loading a different view file).
  readonly resetToken?: number | string;
}

// A primitive identity for the effect below: a fresh `source` object literal
// every render must not look like a pin change and re-trigger the root fetch.
function sourceKey(source: ViewFilterTreeSource): string {
  return source.kind === "local"
    ? `local:${source.repositoryPath}`
    : `remote:${source.remoteUrl}`;
}

export const ViewFilterTree = ({
  source,
  repository,
  revision,
  onSelectionChange,
  initialSelections,
  readOnly = false,
  resetToken,
}: ViewFilterTreeProps) => {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();

  const [fetchState, setFetchState] = useState<FetchState>(INITIAL_FETCH_STATE);
  const [expandedPaths, setExpandedPaths] = useState<Record<string, boolean>>(
    Object.create(null)
  );
  const [selections, setSelections] = useState<ViewFilterSelections>(
    initialSelections ?? EMPTY_SELECTIONS
  );

  // Per-path request counters, not state — a response only applies if it's
  // still the latest for its path.
  const requestGenerationRef = useRef<Record<string, number>>(
    Object.create(null)
  );

  // Bumped on every pin change, so an old pin's in-flight request for *any*
  // path (not just root) can't write stale data into the new pin's state.
  const pinGenerationRef = useRef(0);

  const loadChildren = useCallback(
    async (path: string, parentNodeId: number) => {
      const pinGeneration = pinGenerationRef.current;
      const generation = (requestGenerationRef.current[path] ?? 0) + 1;
      requestGenerationRef.current = withNullProtoEntry(
        requestGenerationRef.current,
        path,
        generation
      );
      const isStale = () =>
        requestGenerationRef.current[path] !== generation ||
        pinGenerationRef.current !== pinGeneration;

      setFetchState((prev) => {
        const loadingPaths = withNullProtoEntry(
          prev.loadingPaths,
          path,
          true as const
        );
        if (!(path in prev.errorPaths)) return { ...prev, loadingPaths };
        return {
          ...prev,
          loadingPaths,
          errorPaths: withoutNullProtoEntry(prev.errorPaths, path),
        };
      });

      try {
        // Two dispatch calls, not one ternary into dispatch: the two thunks'
        // action types don't unify into a single overload dispatch accepts.
        const entries =
          source.kind === "local"
            ? await dispatch(
                loreRevisionTreeListChildren({
                  repositoryPath: source.repositoryPath,
                  repository,
                  revision,
                  parentNodeId,
                })
              ).unwrap()
            : await dispatch(
                loreRemoteRevisionTreeListChildren({
                  remoteUrl: source.remoteUrl,
                  repository,
                  revision,
                  parentNodeId,
                })
              ).unwrap();
        if (isStale()) return;
        const directories = entries
          .filter((entry) => entry.type === "directory")
          .sort((a, b) => a.name.localeCompare(b.name));
        setFetchState((prev) => ({
          ...prev,
          loadingPaths: withoutNullProtoEntry(prev.loadingPaths, path),
          childrenByPath: withNullProtoEntry(
            prev.childrenByPath,
            path,
            directories
          ),
        }));
      } catch {
        if (isStale()) return;
        setFetchState((prev) => ({
          ...prev,
          loadingPaths: withoutNullProtoEntry(prev.loadingPaths, path),
          errorPaths: withNullProtoEntry(prev.errorPaths, path, true),
        }));
      }
    },
    [dispatch, source, repository, revision]
  );

  useEffect(() => {
    // Discard the old pin's tree outright — every in-flight request is
    // superseded by the generation bump above and no-ops when it settles.
    pinGenerationRef.current += 1;
    setFetchState(INITIAL_FETCH_STATE);
    setExpandedPaths(Object.create(null));
    setSelections(initialSelections ?? EMPTY_SELECTIONS);
    void loadChildren(ROOT_PATH, 0);
    // initialSelections deliberately excluded: a literal-object caller would
    // otherwise re-seed every render. resetToken excluded too — it has its
    // own effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey(source), repository, revision]);

  // resetToken alone re-seeds `selections`: loading a view file while
  // pinned to the same revision must not clear expandedPaths/fetchState
  // or re-request the tree.
  useEffect(() => {
    setSelections(initialSelections ?? EMPTY_SELECTIONS);
    // initialSelections deliberately excluded, same reasoning as above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetToken]);

  const handleToggleExpand = useCallback(
    (path: string, nodeId: number) => {
      setExpandedPaths((prev) => withNullProtoEntry(prev, path, !prev[path]));
      // Gated on loadingPaths so a quick double toggle can't start a
      // duplicate fetch. Still re-fetches on errorPaths: collapsing and
      // re-expanding a failed folder via the row (not the retry link,
      // which calls onRetry directly) should retry too.
      const needsFetch =
        !fetchState.loadingPaths[path] &&
        (!(path in fetchState.childrenByPath) || path in fetchState.errorPaths);
      if (needsFetch) {
        void loadChildren(path, nodeId);
      }
    },
    [
      fetchState.childrenByPath,
      fetchState.errorPaths,
      fetchState.loadingPaths,
      loadChildren,
    ]
  );

  const handleRetry = useCallback(
    (path: string, nodeId: number) => {
      if (!fetchState.loadingPaths[path]) {
        void loadChildren(path, nodeId);
      }
    },
    [fetchState.loadingPaths, loadChildren]
  );

  const handleToggleSelection = useCallback(
    (path: string, checked: boolean) => {
      setSelections((prev) => {
        const next = setCheckState(prev, path, checked);
        onSelectionChange?.(next);
        return next;
      });
    },
    [onSelectionChange]
  );

  const rootEntries = fetchState.childrenByPath[ROOT_PATH];
  const rootLoading = Boolean(fetchState.loadingPaths[ROOT_PATH]);
  const rootError = Boolean(fetchState.errorPaths[ROOT_PATH]);

  if (rootError) {
    return (
      <div css={statusRowStyle}>
        <Text variant="paragraphMD">{t("viewFilterTree.loadError")}</Text>
        <Link onClick={() => void loadChildren(ROOT_PATH, 0)}>
          {t("viewFilterTree.loadError.retry")}
        </Link>
      </div>
    );
  }

  if (rootLoading || rootEntries === undefined) {
    return (
      <div css={statusRowStyle}>
        <ProgressIndicator aria-label={t("viewFilterTree.loading")} />
        <Text variant="paragraphMD">{t("viewFilterTree.loading")}</Text>
      </div>
    );
  }

  return (
    <div css={treeWrapperStyle}>
      {rootEntries.length === 0 ? (
        <Text variant="paragraphMD">{t("viewFilterTree.folder.empty")}</Text>
      ) : (
        rootEntries.map((entry) => (
          <ViewFilterTreeNode
            key={entry.nodeId}
            entry={entry}
            path={entry.name}
            depth={0}
            fetchState={fetchState}
            expandedPaths={expandedPaths}
            selections={selections}
            readOnly={readOnly}
            onToggleExpand={handleToggleExpand}
            onToggleSelection={handleToggleSelection}
            onRetry={handleRetry}
          />
        ))
      )}
    </div>
  );
};
