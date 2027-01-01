// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-FileCopyrightText: 2027 TheAngryPit
// SPDX-License-Identifier: MIT

import { lore } from "@lore-vcs/sdk";
import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { isLocalOnlyRemoteUrl, isNoRemoteError } from "@shared/remoteServer";
import log from "electron-log";

import { createBranchPushSubscription } from "./branchPushSubscription";

import type { BranchPushSubscription } from "./branchPushSubscription";
import type { LoreGlobalArgs } from "@lore-vcs/sdk/types/args";
import type { BranchPushBatch } from "@shared/branchPushes";

const globalsFor = (repositoryPath: string): LoreGlobalArgs =>
  ({ repositoryPath }) as LoreGlobalArgs;

async function isLocalOnly(repositoryPath: string): Promise<boolean> {
  try {
    const events = await lore
      .repositoryConfigGet(
        { ...globalsFor(repositoryPath), offline: true },
        { key: "remote_url" }
      )
      .collectAsync();
    const complete = events.find(
      (event) => event.tag === LoreEventTag.COMPLETE
    );
    if (complete?.data.status !== 0) return false;
    const remote = events.find(
      (event) => event.tag === LoreEventTag.REPOSITORY_CONFIG_GET
    );
    const url = remote?.data.value.trim();
    return !url || isLocalOnlyRemoteUrl(url);
  } catch (error) {
    return isNoRemoteError(error);
  }
}

export function createLoreBranchPushSubscription(
  send: (batch: BranchPushBatch) => void
): BranchPushSubscription {
  return createBranchPushSubscription({
    isLocalOnly,
    subscribe: (repositoryPath) =>
      lore.notificationSubscribe(globalsFor(repositoryPath), {}).asyncIter(),
    unsubscribe: async (repositoryPath) => {
      for await (const _event of lore
        .notificationUnsubscribe(globalsFor(repositoryPath), {})
        .asyncIter())
        continue;
    },
    send,
    log,
  });
}
