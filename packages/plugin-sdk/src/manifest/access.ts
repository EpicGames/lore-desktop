// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export type AccessVerb = "data" | "events" | "call";

const VALID_VERBS: Record<string, AccessVerb> = Object.create(null);
VALID_VERBS["data"] = "data";
VALID_VERBS["events"] = "events";
VALID_VERBS["call"] = "call";

export class AccessParseError extends Error {
  readonly entry: string;
  readonly reason: string;
  constructor(entry: string, reason: string) {
    super(`Invalid grant "${entry}": ${reason}`);
    this.name = "AccessParseError";
    this.entry = entry;
    this.reason = reason;
  }
}

// Precomputed per-verb lookup tables. Exact keys use Object.create(null)
// because grant keys are user-controlled (manifest-authored).
export interface VerbAccess {
  readonly exact: Record<string, true>;
  readonly wildcards: readonly string[];
}

export interface ParsedAccess {
  readonly data: VerbAccess;
  readonly events: VerbAccess;
  readonly call: VerbAccess;
}

const PLUGIN_PREFIX = "plugin:";

// Exported so data-key routers can express "this verb only carries plugin
// keys" as resolveDataKey's `isHostKey` predicate rather than hand-rolling
// the prefix test at each router.
export function isPluginKey(key: string): boolean {
  return key.startsWith(PLUGIN_PREFIX);
}

// Parses a `plugin:<id>/<localKey>` string into its constituent parts.
// Scoped npm ids (`@scope/name`) contain a `/` inside the id itself, so
// when the segment after `plugin:` starts with `@`, the id extends to the
// second `/` (e.g. `plugin:@lore/be/cmd` → id `@lore/be`, localKey `cmd`).
// Returns null when the key is not a valid plugin key shape.
export function parsePluginKey(
  key: string
): { id: string; localKey: string } | null {
  if (!key.startsWith(PLUGIN_PREFIX)) return null;
  const afterPrefix = key.slice(PLUGIN_PREFIX.length);
  const firstSlash = afterPrefix.indexOf("/");
  if (firstSlash === -1) return null;

  if (afterPrefix.startsWith("@")) {
    // Scoped id: `@scope/name/localKey` — id spans to the second `/`
    const secondSlash = afterPrefix.indexOf("/", firstSlash + 1);
    if (secondSlash === -1) return null;
    return {
      id: afterPrefix.slice(0, secondSlash),
      localKey: afterPrefix.slice(secondSlash + 1),
    };
  }

  return {
    id: afterPrefix.slice(0, firstSlash),
    localKey: afterPrefix.slice(firstSlash + 1),
  };
}

function validateEntry(entry: string): { verb: AccessVerb; key: string } {
  const colonIdx = entry.indexOf(":");
  if (colonIdx === -1) {
    throw new AccessParseError(
      entry,
      "missing verb prefix (expected <verb>:<key>)"
    );
  }

  const verbStr = entry.slice(0, colonIdx);
  const verb = VALID_VERBS[verbStr];
  if (!verb) {
    throw new AccessParseError(entry, `unknown verb "${verbStr}"`);
  }

  const key = entry.slice(colonIdx + 1);
  if (!key) {
    throw new AccessParseError(entry, "empty key");
  }

  const starIdx = key.indexOf("*");
  if (starIdx !== -1) {
    // Wildcard must be trailing (last character)
    if (starIdx !== key.length - 1) {
      throw new AccessParseError(entry, "wildcard '*' must be trailing");
    }

    const prefix = key.slice(0, -1);

    // A plugin-scoped wildcard must have a complete plugin:<id>/ prefix so
    // that matchesWildcard can resolve the plugin id. Without it the grant
    // silently matches nothing (parsePluginKey returns null).
    if (isPluginKey(key) && !parsePluginKey(prefix + "x")) {
      throw new AccessParseError(
        entry,
        "plugin-scoped wildcard requires a complete plugin:<id>/ prefix"
      );
    }

    if (verb === "call") {
      // call: host keys must be exact — no wildcards
      if (!isPluginKey(key)) {
        throw new AccessParseError(
          entry,
          "call grants for host keys do not support wildcards"
        );
      }
      // call:plugin:<id>/* is the only allowed wildcard form.
      // Append a dummy char so parsePluginKey can extract the id from the
      // prefix (which ends with `/` for valid whole-suffix wildcards).
      const parsed = parsePluginKey(prefix + "x");
      if (!parsed) {
        // No valid plugin id found — either truly malformed or a partial
        // wildcard like `plugin:other/foo*` where the prefix doesn't
        // contain a complete `plugin:<id>/` structure.
        throw new AccessParseError(
          entry,
          `call grants only support whole-suffix wildcard (call:plugin:<id>/*), got partial wildcard`
        );
      }
      // Verify it's the whole-suffix form: prefix must be exactly
      // `plugin:<id>/` with no extra path segments in the local key
      const expectedPrefix = `${PLUGIN_PREFIX}${parsed.id}/`;
      if (prefix !== expectedPrefix) {
        throw new AccessParseError(
          entry,
          `call grants only support whole-suffix wildcard (call:plugin:<id>/*), got partial wildcard`
        );
      }
    }
  }

  if (isPluginKey(key)) {
    // Strip trailing wildcard for the local-key check
    const isWildcard = key.endsWith("*");
    const keyWithoutWild = isWildcard ? key.slice(0, -1) : key;
    const parsed = parsePluginKey(keyWithoutWild);

    // Exact plugin keys get the same shape check the wildcard branch above
    // applies: `call:plugin:other` (no `/command`) and `events:plugin:`
    // parse as grants but can never match anything at runtime, so the
    // manifest must fail to load rather than the grant failing silently.
    // An empty local key (`plugin:other/`) is rejected for the same reason.
    // Wildcards are exempt: their local key is legitimately empty.
    if (!isWildcard && (!parsed || !parsed.localKey)) {
      throw new AccessParseError(
        entry,
        "plugin-scoped grant requires a complete plugin:<id>/<key>"
      );
    }

    // _-privacy: explicit grants naming a foreign plugin's _-key are
    // rejected. Only when the key explicitly names a _-prefixed segment
    // (not a wildcard that merely could match one).
    if (parsed && parsed.localKey.startsWith("_")) {
      throw new AccessParseError(
        entry,
        `cannot grant access to private key "${key}" (keys starting with "_" are own-plugin-only)`
      );
    }
  }

  return { verb, key };
}

// Throws AccessParseError on the first invalid entry. Returns precomputed
// per-verb lookups (exact-key sets + wildcard prefix lists).
export function parseAccess(raw: readonly string[]): ParsedAccess {
  const result: Record<
    AccessVerb,
    { exact: Record<string, true>; wildcards: string[] }
  > = {
    data: { exact: Object.create(null), wildcards: [] },
    events: { exact: Object.create(null), wildcards: [] },
    call: { exact: Object.create(null), wildcards: [] },
  };

  for (const entry of raw) {
    const { verb, key } = validateEntry(entry);

    if (key.endsWith("*")) {
      const prefix = key.slice(0, -1);
      result[verb].wildcards.push(prefix);
    } else {
      result[verb].exact[key] = true;
    }
  }

  return result;
}
