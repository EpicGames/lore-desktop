// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Global mount point for `workspace.requestView`, callable from any page.
// RepositoryViewModalConnected is otherwise only instantiated with local
// open state in page-scoped places (ViewPillConnected, SyncButtonConnected,
// FilesTreeConnected) — none exist everywhere. Renders its own instance,
// driven by workspaceViewRequestSlice, and null when nothing is pending.
// Mounted unconditionally in main.tsx.

import { RepositoryViewModalConnected } from "@renderer/components/connected/RepositoryViewModalConnected";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryRepositoryPathSelector } from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { clearWorkspaceViewRequest } from "@renderer/state/slices/workspaceViewRequestSlice";
import { useCallback, useEffect } from "react";

export const WorkspaceViewRequestModalConnected = () => {
  const dispatch = useAppDispatch();
  const pending = useAppSelector((state) => state.workspaceViewRequest.pending);
  const currentRepositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );

  const handleClose = useCallback(() => {
    dispatch(clearWorkspaceViewRequest());
  }, [dispatch]);

  // Path, not id — two clones share a URC id, so id alone wouldn't catch
  // a switch between them.
  const isStale =
    pending !== null && pending.repositoryPath !== currentRepositoryPath;

  useEffect(() => {
    if (isStale) dispatch(clearWorkspaceViewRequest());
  }, [isStale, dispatch]);

  if (!pending || isStale) return null;

  return (
    <RepositoryViewModalConnected
      isOpen
      onClose={handleClose}
      requestedViewFile={pending.viewFile}
      requestedByPluginId={pending.pluginId}
    />
  );
};
