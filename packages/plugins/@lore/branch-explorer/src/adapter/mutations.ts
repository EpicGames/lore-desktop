// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Mutation-routing handlers. The visualizer emits `uefnArchiveBranch` ({ id })
// from a lane's context menu and `uefnRevisionSync` ({ revisionId }) from a
// revision's sync action. Reshaped from the shim's archiveRequestHandler /
// revisionSyncHandler, dropping the `postToHost` forward: in-process the
// adapter calls the host mutation directly via `commands.call`.
//
// Archive == delete in the unified model. The viz sends a branch id, but
// `commands.call("repository.archive")` keys by branch name, so resolve
// id→name via `data.get("repository.branches")` first; an id that resolves
// to no branch is a guarded no-op.

import type { CommandHandler } from "./commandRouter";
import type {
  PluginData,
  PluginCommandsNamespace,
} from "@lore-vcs/desktop-plugins-sdk";

export interface MutationHandlerLog {
  warn(message: string, ...args: unknown[]): void;
}

export interface ArchiveBranchHandlerDeps {
  data: Pick<PluginData, "get">;
  commands: Pick<PluginCommandsNamespace, "call">;
  log: MutationHandlerLog;
}

export function createArchiveBranchHandler(
  deps: ArchiveBranchHandlerDeps
): CommandHandler {
  return (commandId, payload) => {
    const id = (payload as { id?: unknown } | null)?.id;
    if (typeof id !== "string" || id === "") {
      deps.log.warn(
        `[branch-explorer/adapter] uefnArchiveBranch dropped: missing branch id; id=${commandId}`
      );
      return;
    }
    void archiveBranch(commandId, id, deps);
  };
}

async function archiveBranch(
  commandId: string,
  id: string,
  deps: ArchiveBranchHandlerDeps
): Promise<void> {
  const branches = await deps.data.get("repository.branches");
  // Undefined (no complete branch list yet) falls into the same drop path as
  // an unknown id — archiving needs the branch name.
  const match = branches?.find((b) => b.id === id);
  if (!match) {
    deps.log.warn(
      `[branch-explorer/adapter] uefnArchiveBranch dropped: no branch for id; id=${commandId} branchId=${id}`
    );
    return;
  }
  await deps.commands.call("repository.archive", { branchName: match.name });
}

export interface RevisionSyncHandlerDeps {
  commands: Pick<PluginCommandsNamespace, "call">;
  log: MutationHandlerLog;
}

export function createRevisionSyncHandler(
  deps: RevisionSyncHandlerDeps
): CommandHandler {
  return (commandId, payload) => {
    const revisionId = (payload as { revisionId?: unknown } | null)?.revisionId;
    if (typeof revisionId !== "string" || revisionId === "") {
      deps.log.warn(
        `[branch-explorer/adapter] uefnRevisionSync dropped: missing revision id; id=${commandId}`
      );
      return;
    }
    // The visualizer only sends revisionId — the host resolves
    // revisionNumber/title/branchId from loaded state.
    void deps.commands.call("repository.syncToRevision", {
      revision: revisionId,
    });
  };
}
