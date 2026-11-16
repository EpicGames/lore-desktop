// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Cross-process totality checker: verifies that every key in the SDK
// contract has a registered domain implementation and vice-versa.
// Per-domain `satisfies` checks enforce value correctness; this file
// checks registration totality across both processes.

import { hostEventKeyFlags } from "@shared/hostEventKeys";

import type { rendererDomains } from "./index";
import type { mainDomains } from "../../../../main/plugins/domains";
import type {
  InferData,
  InferEvents,
  InferHostCommands,
  HostDataContract,
  HostEventsContract,
  HostCommandsContract,
  HostEvents,
} from "@lore-vcs/desktop-plugins-sdk";

// Merge unions of object types into a single intersection so indexed
// access over a multi-domain tuple produces one flat map, not a union.
type UnionToIntersection<U> = (
  U extends unknown ? (x: U) => void : never
) extends (x: infer I) => void
  ? I
  : never;

// --- Inferred maps from registration arrays ---

type AllRendererDomains = (typeof rendererDomains)[number];
type AllMainDomains = (typeof mainDomains)[number];

type InferredData = InferData<UnionToIntersection<AllRendererDomains["data"]>>;
type InferredRendererEvents = InferEvents<
  UnionToIntersection<AllRendererDomains["events"]>
>;
type InferredMainEvents = InferEvents<
  UnionToIntersection<AllMainDomains["events"]>
>;
type InferredEvents = InferredRendererEvents & InferredMainEvents;

type InferredRendererCommands = InferHostCommands<
  UnionToIntersection<AllRendererDomains["commands"]>
>;
type InferredMainCommands = InferHostCommands<
  UnionToIntersection<AllMainDomains["commands"]>
>;
type InferredCommands = InferredRendererCommands & InferredMainCommands;

// --- Bidirectional key-set checks ---
// Contract key with no registered implementation = compile error.
// Registered key missing from the contract = compile error.
// Resolves to `true` when the key sets match, otherwise to an error
// object that is not assignable from `true`.

type AssertKeysMatch<Label extends string, Contract, Impl> = [
  Exclude<keyof Contract, keyof Impl>,
] extends [never]
  ? [Exclude<keyof Impl, keyof Contract>] extends [never]
    ? true
    : {
        ERROR: `${Label}: extra keys in implementation`;
        keys: Exclude<keyof Impl, keyof Contract>;
      }
  : {
      ERROR: `${Label}: missing keys in implementation`;
      keys: Exclude<keyof Contract, keyof Impl>;
    };

// `true` is only assignable when both key sets match exactly.
export const _dataCheck: AssertKeysMatch<
  "HostData",
  HostDataContract,
  InferredData
> = true;
export const _eventsCheck: AssertKeysMatch<
  "HostEvents",
  HostEventsContract,
  InferredEvents
> = true;
export const _commandsCheck: AssertKeysMatch<
  "HostCommands",
  HostCommandsContract,
  InferredCommands
> = true;

// --- Runtime allow-list pairing ---
// Pairs the hostEventKeyFlags runtime object with the merged HostEvents
// contract: missing or extra keys fail compilation.

type FlagKeys = keyof typeof hostEventKeyFlags;
type _ExtraKeysCheck =
  Exclude<FlagKeys, keyof HostEvents> extends never
    ? unknown
    : { ERROR: Exclude<FlagKeys, keyof HostEvents> };
export const _hostEventKeysVerified: Record<keyof HostEvents, true> &
  _ExtraKeysCheck = hostEventKeyFlags;
