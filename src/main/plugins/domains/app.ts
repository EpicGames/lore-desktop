// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  payload,
  type AppEvents,
  type AppCommands,
  type EventBindingsFor,
  type HostCommandImplsFor,
} from "@lore-vcs/desktop-plugins-sdk";

import { defineMainDomain, type MainCommandHost } from "./defineMainDomain";

import type { FsChangeSet } from "@shared/fs";

const appEvents = {
  "fs.changed": payload<{ changes: FsChangeSet }>(),
} satisfies EventBindingsFor<AppEvents>;

const appCommands = {
  "app.versions": async (
    _main: MainCommandHost,
    _args: Record<string, never>
  ): Promise<{ electron: string; chrome: string; node: string }> => {
    // Defensive read: this file is type-included in the renderer tsconfig
    // where `process` is not a global.
    const versions =
      (globalThis as { process?: { versions?: Record<string, string> } })
        .process?.versions ?? {};
    return {
      electron: versions["electron"] ?? "",
      chrome: versions["chrome"] ?? "",
      node: versions["node"] ?? "",
    };
  },
} satisfies HostCommandImplsFor<AppCommands>;

export const app = defineMainDomain({
  events: appEvents,
  commands: appCommands,
});
