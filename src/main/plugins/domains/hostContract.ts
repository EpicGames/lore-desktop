// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Node-program subset check: verifies main-domain keys are subsets of
// the SDK contract. The full bidirectional totality check lives in the
// web-program hostContract (which sees both renderer and main domains).

import type { mainDomains } from "./index";
import type {
  InferEvents,
  InferHostCommands,
  HostEventsContract,
  HostCommandsContract,
} from "@lore-vcs/desktop-plugins-sdk";

type AllMainDomains = (typeof mainDomains)[number];
type InferredEvents = InferEvents<AllMainDomains["events"]>;
type InferredCommands = InferHostCommands<AllMainDomains["commands"]>;

// Extra keys in main domains not present in the contract = compile error.
// Resolves to `true` when OK, error object otherwise.
type AssertSubset<Label extends string, Superset, Subset> = [
  Exclude<keyof Subset, keyof Superset>,
] extends [never]
  ? true
  : {
      ERROR: `${Label}: extra keys`;
      keys: Exclude<keyof Subset, keyof Superset>;
    };

export const _mainEventsCheck: AssertSubset<
  "MainEvents ⊆ HostEventsContract",
  HostEventsContract,
  InferredEvents
> = true;
export const _mainCommandsCheck: AssertSubset<
  "MainCommands ⊆ HostCommandsContract",
  HostCommandsContract,
  InferredCommands
> = true;
