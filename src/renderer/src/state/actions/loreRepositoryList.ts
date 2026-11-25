// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { createAsyncThunk } from "@reduxjs/toolkit";
import { awaitLoreInvoke } from "@renderer/utils/awaitLoreInvoke";
import { getErrorMessage } from "@shared/loreErrors";
import { ulid } from "ulid";

import { classifyRepositoryListFailure } from "./repositoryListFailure";

import type { RepositoryListFailure } from "./repositoryListFailure";
import type {
  LoreAuthLoginInteractiveArgs,
  LoreRepositoryListArgs,
} from "@lore-vcs/sdk/types/args";
import type {
  LoreCompleteEvent,
  LoreRepositoryDataEventData,
  LoreRepositoryListEntryEvent,
} from "@lore-vcs/sdk/types/events";

const LIST_FAILED_MESSAGE = "Failed to list repositories";

export interface RemoteRepositoryEntry {
  id: string;
  name: string;
  orgName: string | null;
  repoPath: string;
  description: string | null;
  defaultBranchName: string | null;
  creator: string | null;
  created: number | null;
  isFavorite?: boolean;
  // Resolved creator username; undefined = unresolved, "" = no match.
  creatorUsername?: string;
}

interface ListCollector {
  entries: LoreRepositoryListEntryEvent[];
  metaById: Record<string, LoreRepositoryDataEventData | undefined>;
  // Captured here because awaitLoreInvoke rejects with a message only, dropping
  // the status. Best-effort — see classifyRepositoryListFailure.
  status?: number;
}

function createCollector(): ListCollector {
  return { entries: [], metaById: Object.create(null) };
}

type FetchOutcome =
  | { ok: true; collector: ListCollector }
  | { ok: false; failure: RepositoryListFailure };

// Never rejects: every failure comes back classified, so the caller decides
// whether it is worth a login rather than assuming one.
async function fetchRepositoryList(serverUrl: string): Promise<FetchOutcome> {
  const collector = createCollector();

  try {
    await awaitLoreInvoke<LoreRepositoryListArgs>({
      // The invoke reply travels on a separate IPC channel than the streamed
      // REPOSITORY_LIST_ENTRY events and can arrive first — resolving on it
      // tears the subscription down before entries land, returning an empty
      // (or partial) list. COMPLETE is the stream's terminal event, so every
      // entry has already reached onEvent by the time it fires.
      resolveOnComplete: true,
      args: {
        commandId: ulid(),
        loreLibCall: "repositoryList",
        repositoryPath: "",
        loreLibArgs: { url: serverUrl },
      },
      onEvent: (event) => {
        if (event.tag === LoreEventTag.REPOSITORY_LIST_ENTRY) {
          collector.entries.push(event as LoreRepositoryListEntryEvent);
        } else if (event.tag === LoreEventTag.REPOSITORY_DATA) {
          const data = event.data as LoreRepositoryDataEventData;
          collector.metaById[String(data.id)] = data;
        } else if (event.tag === LoreEventTag.COMPLETE) {
          collector.status = (event as LoreCompleteEvent).data.status;
        }
      },
    });
  } catch (err) {
    return {
      ok: false,
      failure: classifyRepositoryListFailure(
        collector.status,
        getErrorMessage(err)
      ),
    };
  }

  return { ok: true, collector };
}

function listFailure(failure: RepositoryListFailure): Error {
  return Object.assign(new Error(failure.message || LIST_FAILED_MESSAGE), {
    code: failure.kind,
  });
}

async function loginInteractive(serverUrl: string) {
  try {
    await awaitLoreInvoke<LoreAuthLoginInteractiveArgs>({
      args: {
        commandId: ulid(),
        loreLibCall: "authLoginInteractive",
        repositoryPath: "",
        loreLibArgs: { noBrowser: false, remoteUrl: serverUrl },
      },
    });
    return true;
  } catch {
    return false;
  }
}

export const loreRepositoryList = createAsyncThunk<
  RemoteRepositoryEntry[],
  { serverUrl: string }
>("lore/repositoryList", async ({ serverUrl }) => {
  let outcome = await fetchRepositoryList(serverUrl);

  if (!outcome.ok) {
    // Only a missing credential is fixable by logging in; popping a browser
    // login window for a DNS failure tells the user to fix the wrong thing.
    if (outcome.failure.kind !== "needsLogin") {
      throw listFailure(outcome.failure);
    }
    // A cancelled or impossible login (authless server) leaves the list error
    // as the only diagnostic, so surface it rather than the generic message.
    if (!(await loginInteractive(serverUrl))) {
      throw listFailure(outcome.failure);
    }
    outcome = await fetchRepositoryList(serverUrl);
    if (!outcome.ok) {
      throw listFailure(outcome.failure);
    }
  }

  const collector = outcome.collector;

  return collector.entries.map((e) => {
    const id = String(e.data.id);
    const meta = collector.metaById[id];

    // Names are opaque strings (may contain slashes); no org is extracted.
    const rawName = String(meta?.name ?? e.data.name);

    return {
      id,
      name: rawName,
      orgName: null,
      repoPath: rawName,
      description: meta ? String(meta.description) || null : null,
      defaultBranchName: meta ? String(meta.defaultBranchName) || null : null,
      creator: meta ? String(meta.creator) || null : null,
      created: meta ? (meta.created as number) : null,
    };
  });
});
