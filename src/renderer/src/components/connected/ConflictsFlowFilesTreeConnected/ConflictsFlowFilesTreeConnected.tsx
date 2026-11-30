// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { fileTreeSelectedPathSelector } from "@renderer/state/selectors/fileTreeSelectedPathSelector";
import { lastLoadedRepositoryConflictsCountSelector } from "@renderer/state/selectors/lastLoadedRepositoryConflictsCountSelector";
import { lastLoadedRepositoryConflictsFileTreeSelector } from "@renderer/state/selectors/lastLoadedRepositoryConflictsFileTreeSelector";
import {
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryRevisionSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { buildConflictsUrl } from "@renderer/utils/urlHelpers";
import { useCallback, useLayoutEffect, useRef } from "react";
import { push } from "redux-first-history";

import { FilesTree } from "../../FilesTree";
import { AUTO_EXPAND_MAX_FILES } from "../../FilesTree/constants";
import { FilesTreeContextMenuConnected } from "../FilesTreeContextMenuConnected";

import type { FsNode } from "@shared/fs";
import type React from "react";

export interface IConflictsFlowFilesTreeConnectedProps {
  selectedFilePaths: ReadonlySet<string>;
  onSelectionChange: (paths: Set<string>) => void;
}

export const ConflictsFlowFilesTreeConnected = ({
  selectedFilePaths,
  onSelectionChange,
}: IConflictsFlowFilesTreeConnectedProps) => {
  const dispatch = useAppDispatch();

  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const hashId = useAppSelector(lastLoadedRepositoryRevisionSelector);
  const filesTree = useAppSelector(
    lastLoadedRepositoryConflictsFileTreeSelector
  );
  const selectedFilePath = useAppSelector(fileTreeSelectedPathSelector);
  const conflictCount = useAppSelector(
    (state) => lastLoadedRepositoryConflictsCountSelector(state).total
  );
  // Track last clicked path for shift+click range selection
  const lastClickedPath = useRef<string | null>(null);

  const onFileClick = useCallback(
    (node: FsNode) => {
      if (!repositoryId || !hashId) return;
      if (node.type !== "directory") {
        lastClickedPath.current = `/${node.relativePath}`;
        onSelectionChange(new Set());
        dispatch(push(buildConflictsUrl(repositoryId, node.relativePath)));
      }
    },
    [dispatch, hashId, onSelectionChange, repositoryId]
  );

  const onDirectoryClick = useCallback(
    (node: FsNode, _willOpen: boolean) => {
      if (repositoryId) {
        dispatch(
          push(buildConflictsUrl(repositoryId, `${node.relativePath}/`))
        );
      }
    },
    [repositoryId, dispatch]
  );

  // filesTree is rebuilt on every status read and the selection props change per
  // click. Closing over them would churn onFileMultiSelect's identity, which
  // FilesTreeNode's comparator now compares. No dep array: mirror every render.
  const filesTreeRef = useRef(filesTree);
  const selectedFilePathsRef = useRef(selectedFilePaths);
  const selectedFilePathRef = useRef(selectedFilePath);
  useLayoutEffect(() => {
    filesTreeRef.current = filesTree;
    selectedFilePathsRef.current = selectedFilePaths;
    selectedFilePathRef.current = selectedFilePath;
  });

  const onFileMultiSelect = useCallback(
    (node: FsNode, event: React.MouseEvent) => {
      const path = `/${node.relativePath}`;

      if (event.shiftKey && lastClickedPath.current) {
        // Collect all file paths in tree order for range selection
        const flatPaths: string[] = [];
        const collect = (nodes: FsNode[]) => {
          for (const n of nodes) {
            if (n.type !== "directory") {
              flatPaths.push(`/${n.relativePath}`);
            }
            if (n.children) collect(n.children);
          }
        };
        collect(filesTreeRef.current);

        const anchorIdx = flatPaths.indexOf(lastClickedPath.current);
        const targetIdx = flatPaths.indexOf(path);
        if (anchorIdx !== -1 && targetIdx !== -1) {
          const [from, to] =
            anchorIdx < targetIdx
              ? [anchorIdx, targetIdx]
              : [targetIdx, anchorIdx];
          onSelectionChange(new Set(flatPaths.slice(from, to + 1)));
          return;
        }
      }

      // Ctrl/Cmd+click: toggle
      const next = new Set(selectedFilePathsRef.current);
      // When starting a new multi-selection, include the currently viewed file
      const currentFilePath = selectedFilePathRef.current;
      if (next.size === 0 && currentFilePath && currentFilePath !== path) {
        next.add(currentFilePath);
      }
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
        lastClickedPath.current = path;
      }
      onSelectionChange(next);
    },
    [onSelectionChange]
  );

  return (
    <>
      <FilesTree
        tree={filesTree}
        selectedFilePath={selectedFilePath}
        multiSelectedFilePaths={selectedFilePaths}
        onFileClick={onFileClick}
        onDirectoryClick={onDirectoryClick}
        onFileMultiSelect={onFileMultiSelect}
        // See AUTO_EXPAND_MAX_FILES.
        expandedByDefault={conflictCount <= AUTO_EXPAND_MAX_FILES}
      />
      <FilesTreeContextMenuConnected />
    </>
  );
};
