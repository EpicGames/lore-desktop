// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Maps command names (LoreCommands values, e.g. `lore_branch_list`) to
// per-command handlers.
//
// Fire-and-forget — handler errors are caught and logged, never
// propagated. The visualizer's IIpcProvider.send is `void`; a sync throw
// inside a handler would surface as an uncaught error in the viz's command
// chain. Unknown/unmapped commands log-and-drop (the viz issues an unmapped
// `init` at construction by design).

export type CommandHandler = (commandId: string, payload: unknown) => void;

export interface CommandRouter {
  dispatch(commandId: string, commandName: string, payload: unknown): void;
}

export interface CommandRouterLog {
  warn(message: string, ...args: unknown[]): void;
}

export interface CommandRouterDeps {
  // Read at dispatch time, so handlers registered after the router is
  // created still resolve.
  handlers: Readonly<Record<string, CommandHandler>>;
  log: CommandRouterLog;
}

export function createCommandRouter(deps: CommandRouterDeps): CommandRouter {
  return {
    dispatch(commandId, commandName, payload) {
      const handler = deps.handlers[commandName];
      if (!handler) {
        deps.log.warn(
          `[branch-explorer/adapter] send("${commandName}") dropped: unmapped command; id=${commandId}`
        );
        return;
      }
      try {
        handler(commandId, payload);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        deps.log.warn(
          `[branch-explorer/adapter] send("${commandName}") handler threw: ${reason}; id=${commandId}`
        );
      }
    },
  };
}
