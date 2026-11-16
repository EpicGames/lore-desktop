// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// A plugin's own contract — the typed shape one plugin exposes to others
// and to the host. Side-annotated: each key is assigned to the process
// (main or renderer) that owns it. Contrast with ./contract/ which is the
// HOST contract (what the host offers plugins).

export interface PluginContract {
  main?: {
    data?: Record<string, unknown>;
    commands?: Record<string, { args: unknown; result: unknown }>;
  };
  renderer?: {
    data?: Record<string, unknown>;
  };
  events?: Record<string, unknown>;
}

// --- Key unions --------------------------------------------------------
// Each resolves to `never` when the corresponding branch is absent.

export type MainDataKeys<C extends PluginContract> = C extends {
  main: { data: infer D };
}
  ? keyof D & string
  : never;

export type RendererDataKeys<C extends PluginContract> = C extends {
  renderer: { data: infer D };
}
  ? keyof D & string
  : never;

export type EventKeys<C extends PluginContract> = C extends {
  events: infer E;
}
  ? keyof E & string
  : never;

export type CommandKeys<C extends PluginContract> = C extends {
  main: { commands: infer Cmds };
}
  ? keyof Cmds & string
  : never;

// --- Value lookups -----------------------------------------------------
// Conditional extraction so a missing branch yields `never` rather than
// an index-into-undefined error.

export type MainDataValue<
  C extends PluginContract,
  K extends string,
> = C extends { main: { data: infer D } }
  ? K extends keyof D
    ? D[K]
    : never
  : never;

export type RendererDataValue<
  C extends PluginContract,
  K extends string,
> = C extends { renderer: { data: infer D } }
  ? K extends keyof D
    ? D[K]
    : never
  : never;

export type EventPayload<
  C extends PluginContract,
  K extends string,
> = C extends { events: infer E } ? (K extends keyof E ? E[K] : never) : never;

export type CommandArgs<
  C extends PluginContract,
  K extends string,
> = C extends { main: { commands: infer Cmds } }
  ? K extends keyof Cmds
    ? Cmds[K] extends { args: infer A }
      ? A
      : never
    : never
  : never;

export type CommandResult<
  C extends PluginContract,
  K extends string,
> = C extends { main: { commands: infer Cmds } }
  ? K extends keyof Cmds
    ? Cmds[K] extends { result: infer R }
      ? R
      : never
    : never
  : never;

// --- Combined data keys (cross-process reads) ----------------------------
// Both main and renderer entries may read each other's data keys via
// get/on (cross-process mirror). expose stays one-sided.

export type AllDataKeys<C extends PluginContract> =
  | MainDataKeys<C>
  | RendererDataKeys<C>;

export type AllDataValue<C extends PluginContract, K extends string> =
  | MainDataValue<C, K>
  | RendererDataValue<C, K>;
