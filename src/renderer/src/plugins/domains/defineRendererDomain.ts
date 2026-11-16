// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Host-internal domain constructor for renderer-side domains. NOT exported
// by the SDK — the trust boundary is that plugins cannot import this.

import type {
  CommandInvocationContext,
  Domain,
} from "@lore-vcs/desktop-plugins-sdk";
import type { AppDispatch, RootState } from "@renderer/state/store";

export interface RendererCommandHost {
  dispatch: AppDispatch;
  getState: () => RootState;
}

export type RendererCommandImpl = (
  host: RendererCommandHost,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- contravariant parameter: mirrors SDK's domain.ts pattern
  args: any,
  ctx: CommandInvocationContext
) => unknown;

// Sections are optional; each is a plain string-keyed map of selectors,
// event bindings, or command implementations.
export interface RendererDomainInput {
  readonly data?: Record<string, unknown>;
  readonly events?: Record<string, unknown>;
  readonly commands?: Record<string, unknown>;
}

export function defineRendererDomain<const D extends RendererDomainInput>(
  domain: D
): Domain<D, "renderer"> {
  return { ...domain, $source: "renderer" } as Domain<D, "renderer">;
}
