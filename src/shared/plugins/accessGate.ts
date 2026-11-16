// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  GrantDenied,
  isPluginKey,
  parsePluginKey,
  type AccessVerb,
  type ParsedAccess,
} from "@lore-vcs/desktop-plugins-sdk";

// The grant-string parser lives in the SDK so the plugin CLI can validate a
// manifest without the host. Re-exported here so every host importer keeps
// resolving these names through one module instance.
export {
  AccessParseError,
  isPluginKey,
  parseAccess,
  parsePluginKey,
} from "@lore-vcs/desktop-plugins-sdk";
export type {
  AccessVerb,
  ParsedAccess,
  VerbAccess,
} from "@lore-vcs/desktop-plugins-sdk";

const PLUGIN_PREFIX = "plugin:";

function isPrivatePluginKey(key: string): boolean {
  const parsed = parsePluginKey(key);
  return parsed !== null && parsed.localKey.startsWith("_");
}

export interface GateDenial {
  pluginId: string;
  verb: AccessVerb;
  key: string;
  missingGrant: string;
}

function matchesWildcard(wildcards: readonly string[], key: string): boolean {
  for (const prefix of wildcards) {
    // plugin-boundary scoping: a host-space wildcard (prefix doesn't start
    // with "plugin:") never matches a plugin key, and vice versa.
    const prefixIsPlugin = isPluginKey(prefix);
    const keyIsPlugin = isPluginKey(key);

    if (prefixIsPlugin !== keyIsPlugin) continue;

    if (prefixIsPlugin) {
      // Scoped to a specific plugin id — prefix must share the same
      // plugin:<id>/ segment. We append a dummy char to the prefix so
      // parsePluginKey sees a valid local key after the trailing `/`.
      const prefixParsed = parsePluginKey(prefix + "x");
      const keyParsed = parsePluginKey(key);
      if (!prefixParsed || !keyParsed) continue;
      if (prefixParsed.id !== keyParsed.id) continue;
    }

    if (key.startsWith(prefix)) {
      // _-privacy: wildcard never matches _-prefixed plugin keys
      if (keyIsPlugin && isPrivatePluginKey(key)) continue;
      return true;
    }
  }
  return false;
}

// Own `plugin:<pluginId>/` prefix is implicitly allowed for every verb
// (including _-keys — privacy only restricts foreign access).
export type AccessGate = ReturnType<typeof makeGate>;

export function makeGate(
  opts: { pluginId: string; grants: ParsedAccess },
  hooks: { onDenial: (denial: GateDenial) => void }
): { check(verb: AccessVerb, key: string): void } {
  const { pluginId, grants } = opts;
  const ownPrefix = `${PLUGIN_PREFIX}${pluginId}/`;

  return {
    check(verb: AccessVerb, key: string): void {
      // Own-prefix implicit access
      if (key.startsWith(ownPrefix)) return;

      const verbAccess = grants[verb];

      // Exact match
      if (verbAccess.exact[key]) return;

      // Wildcard match
      if (matchesWildcard(verbAccess.wildcards, key)) return;

      // Denied
      const missingGrant = `${verb}:${key}`;
      const denial: GateDenial = { pluginId, verb, key, missingGrant };
      hooks.onDenial(denial);
      throw new GrantDenied(pluginId, verb, key);
    },
  };
}
