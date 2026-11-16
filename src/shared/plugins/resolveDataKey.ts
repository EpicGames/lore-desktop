// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Single shared data-key resolver for all four plugin data consumers:
//   1. buildDataNamespace        (src/main/plugins/pluginLoader.ts)
//   2. buildRendererDataNamespace (src/renderer/src/plugins/RendererPluginRuntime.ts)
//   3. PerPluginDataStore        (src/renderer/src/plugins/pluginDataStoreAdapter.ts)
//   4. JsComponentData           (src/renderer/src/components/plugins/HtmlMountAdapter.tsx)
//
// Why this exists:
// Each consumer previously decided for itself how to route a key, and fixing
// one left the others divergent. A fifth consumer must not be able to diverge.
//
// Ownership (main-owned vs renderer-owned) is a COMPILE-TIME-ONLY property
// declared via MainDataKeys<C> / RendererDataKeys<C> in the plugin contract.
// There is no runtime carrier — the manifest does not record it, and each
// process's registry knows only its own keys.
//
// So `process` is a THREE-VALUED discovery, not an authoritative fact:
//   "local"   — the calling process's registry has the key exposed
//   "remote"  — the cross-process mirror already knows the key
//   "unknown" — neither side has it yet (dormant / not-yet-exposed)
//
// The OPERATION decides what to do with "unknown":
//   get → wake: true  — route remote-with-wake (data.get against a
//                        dormant plugin activates it)
//   on  → wake: false — the consumer dual-parks: registers in the local
//                        registry AND opens the remote subscription. Whichever
//                        side exposes first delivers; disposing tears down both.
//                        Only one side can ever expose, so
//                        there is no double-delivery. `on` no longer picks a
//                        side, so there is no wrong side to pick.

import { parsePluginKey } from "./accessGate";

export type DataKeyKind = "host" | "own" | "foreign" | "invalid";
export type DataKeyProcess = "local" | "remote" | "unknown";

export interface DataKeyRoute {
  kind: DataKeyKind;
  owner: string | null;
  localKey: string;
  fullKey: string;
  process: DataKeyProcess;
  wake: boolean;
  granted: boolean;
}

export function resolveDataKey(params: {
  callerId: string;
  key: string;
  op: "get" | "on";
  isHostKey: (key: string) => boolean;
  checkGrant: (fullKey: string) => boolean;
  isLocallyExposed: (owner: string, localKey: string) => boolean;
  isRemotelyKnown?: (owner: string, localKey: string) => boolean;
}): DataKeyRoute {
  const {
    callerId,
    key,
    op,
    isHostKey,
    checkGrant,
    isLocallyExposed,
    isRemotelyKnown,
  } = params;

  const wake = op === "get";

  // --- plugin:-prefixed keys ---
  if (key.startsWith("plugin:")) {
    const parsed = parsePluginKey(key);

    if (!parsed) {
      return {
        kind: "invalid",
        owner: null,
        localKey: "",
        fullKey: key,
        process: "unknown",
        wake,
        granted: false,
      };
    }

    const { id: owner, localKey } = parsed;
    const fullKey = `plugin:${owner}/${localKey}`;

    if (owner === callerId) {
      return {
        kind: "own",
        owner,
        localKey,
        fullKey,
        process: probeProcess(
          owner,
          localKey,
          isLocallyExposed,
          isRemotelyKnown
        ),
        wake,
        granted: true,
      };
    }

    // Foreign key — gate-check before probing
    const granted = checkGrant(fullKey);
    return {
      kind: "foreign",
      owner,
      localKey,
      fullKey,
      process: granted
        ? probeProcess(owner, localKey, isLocallyExposed, isRemotelyKnown)
        : "unknown",
      wake,
      granted,
    };
  }

  // --- non-plugin: keys ---

  if (isHostKey(key)) {
    return {
      kind: "host",
      owner: null,
      localKey: key,
      fullKey: key,
      process: "unknown",
      wake,
      granted: true,
    };
  }

  // Bare key that is NOT a host key → caller's own key.
  // This is the sparkline path: ctx.data.get("stats") where callerId owns it.
  const localKey = key;
  const fullKey = `plugin:${callerId}/${localKey}`;
  return {
    kind: "own",
    owner: callerId,
    localKey,
    fullKey,
    process: probeProcess(
      callerId,
      localKey,
      isLocallyExposed,
      isRemotelyKnown
    ),
    wake,
    granted: true,
  };
}

function probeProcess(
  owner: string,
  localKey: string,
  isLocallyExposed: (owner: string, localKey: string) => boolean,
  isRemotelyKnown?: (owner: string, localKey: string) => boolean
): DataKeyProcess {
  if (isLocallyExposed(owner, localKey)) return "local";
  if (isRemotelyKnown?.(owner, localKey)) return "remote";
  return "unknown";
}
