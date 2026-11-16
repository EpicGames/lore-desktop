// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Host-internal: main domains contribute events + commands only.
// The data plane engine is the renderer Redux store; main-side values
// flow as events + pull commands. A `data` section is a compile error.

import type {
  CommandInvocationContext,
  Domain,
  EventPayloadDecl,
} from "@lore-vcs/desktop-plugins-sdk";

// TODO: thread real main services (downloadAsset, watcher handles) (ref 22987)
export type MainCommandHost = Record<never, never>;

// `args: never` keeps impls with narrowed arg types assignable under
// strictFunctionTypes (contravariance); the executor invokes through its own
// unknown-args view after lookup.
export type MainCommandImpl = (
  main: MainCommandHost,
  args: never,
  ctx: CommandInvocationContext
) => unknown;

export type MainCommandEntry = MainCommandImpl;

type MainEventSection = {
  readonly [K: string]: EventPayloadDecl<unknown>;
};

type MainCommandSection = {
  readonly [K: string]: MainCommandEntry;
};

export interface MainDomainInput {
  readonly events?: MainEventSection;
  readonly commands?: MainCommandSection;
  // Data stays renderer-side (Redux); a data section here is a compile error.
  readonly data?: never;
}

export function defineMainDomain<const D extends MainDomainInput>(
  domain: D
): Domain<D, "main"> {
  return { ...domain, $source: "main" } as Domain<D, "main">;
}
