// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { resolveDataKey, type DataKeyRoute } from "../resolveDataKey";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Default probes: nothing is exposed anywhere
const NO_HOST_KEYS = () => false;
const NO_GRANTS = () => false;
const ALL_GRANTED = () => true;
const NOT_LOCAL = () => false;
const NOT_REMOTE = () => false;
const IS_LOCAL = () => true;
const IS_REMOTE = () => true;

// Probe that must never be called — throws if invoked
function throwingProbe(label: string): (...args: unknown[]) => never {
  return () => {
    throw new Error(`${label} should not have been called`);
  };
}

function resolve(
  overrides: Partial<Parameters<typeof resolveDataKey>[0]> &
    Pick<Parameters<typeof resolveDataKey>[0], "key">
): DataKeyRoute {
  return resolveDataKey({
    callerId: overrides.callerId ?? "caller",
    key: overrides.key,
    op: overrides.op ?? "get",
    isHostKey: overrides.isHostKey ?? NO_HOST_KEYS,
    checkGrant: overrides.checkGrant ?? ALL_GRANTED,
    isLocallyExposed: overrides.isLocallyExposed ?? NOT_LOCAL,
    isRemotelyKnown: overrides.isRemotelyKnown ?? NOT_REMOTE,
  });
}

// ---------------------------------------------------------------------------
// kind: own — plugin:<callerId>/<key>
// ---------------------------------------------------------------------------

describe("kind: own", () => {
  it("resolves own key when owner matches callerId", () => {
    const route = resolve({
      callerId: "myPlugin",
      key: "plugin:myPlugin/state",
    });
    expect(route.kind).toBe("own");
    expect(route.owner).toBe("myPlugin");
    expect(route.localKey).toBe("state");
    expect(route.fullKey).toBe("plugin:myPlugin/state");
    expect(route.granted).toBe(true);
  });

  it("own keys are implicitly granted — checkGrant is never called", () => {
    const route = resolve({
      callerId: "myPlugin",
      key: "plugin:myPlugin/state",
      checkGrant: throwingProbe("checkGrant"),
    });
    expect(route.kind).toBe("own");
    expect(route.granted).toBe(true);
  });

  it("own key with scoped id", () => {
    const route = resolve({
      callerId: "@demo/insights",
      key: "plugin:@demo/insights/stats",
    });
    expect(route.kind).toBe("own");
    expect(route.owner).toBe("@demo/insights");
    expect(route.localKey).toBe("stats");
    expect(route.fullKey).toBe("plugin:@demo/insights/stats");
    expect(route.granted).toBe(true);
  });

  it("probes process for own keys", () => {
    const route = resolve({
      callerId: "myPlugin",
      key: "plugin:myPlugin/state",
      isLocallyExposed: (owner, lk) => owner === "myPlugin" && lk === "state",
    });
    expect(route.process).toBe("local");
  });
});

// ---------------------------------------------------------------------------
// kind: foreign — plugin:<otherId>/<key>
// ---------------------------------------------------------------------------

describe("kind: foreign", () => {
  it("resolves foreign key when owner differs from callerId", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:other/data",
      checkGrant: ALL_GRANTED,
    });
    expect(route.kind).toBe("foreign");
    expect(route.owner).toBe("other");
    expect(route.localKey).toBe("data");
    expect(route.fullKey).toBe("plugin:other/data");
    expect(route.granted).toBe(true);
  });

  it("foreign key with scoped owner", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:@demo/insights/stats",
      checkGrant: ALL_GRANTED,
    });
    expect(route.kind).toBe("foreign");
    expect(route.owner).toBe("@demo/insights");
    expect(route.localKey).toBe("stats");
    expect(route.fullKey).toBe("plugin:@demo/insights/stats");
  });

  it("denied foreign key has granted: false", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:other/secret",
      checkGrant: NO_GRANTS,
    });
    expect(route.kind).toBe("foreign");
    expect(route.granted).toBe(false);
  });

  it("denied foreign key does NOT probe process — probes never called", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:other/secret",
      checkGrant: NO_GRANTS,
      isLocallyExposed: throwingProbe("isLocallyExposed"),
      isRemotelyKnown: throwingProbe("isRemotelyKnown"),
    });
    expect(route.process).toBe("unknown");
    expect(route.granted).toBe(false);
  });

  it("granted foreign key probes process", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:other/data",
      checkGrant: ALL_GRANTED,
      isLocallyExposed: (owner, lk) => owner === "other" && lk === "data",
    });
    expect(route.process).toBe("local");
    expect(route.granted).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// kind: host — non-plugin: key recognised by isHostKey
// ---------------------------------------------------------------------------

describe("kind: host", () => {
  it("resolves host key", () => {
    const route = resolve({
      key: "repository.branches",
      isHostKey: (k) => k === "repository.branches",
    });
    expect(route.kind).toBe("host");
    expect(route.owner).toBeNull();
    expect(route.localKey).toBe("repository.branches");
    expect(route.fullKey).toBe("repository.branches");
    expect(route.granted).toBe(true);
    expect(route.process).toBe("unknown");
  });

  it("host keys always have process: unknown", () => {
    const route = resolve({
      key: "repository.branches",
      isHostKey: () => true,
      isLocallyExposed: throwingProbe("isLocallyExposed"),
      isRemotelyKnown: throwingProbe("isRemotelyKnown"),
    });
    expect(route.process).toBe("unknown");
  });

  it("host keys are always granted", () => {
    const route = resolve({
      key: "repository.branches",
      isHostKey: () => true,
      checkGrant: throwingProbe("checkGrant"),
    });
    expect(route.granted).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// kind: own (bare) — non-plugin: key that is NOT a host key
// ---------------------------------------------------------------------------

describe("kind: own (bare key, not host)", () => {
  it("sparkline case: bare key resolves to own with caller as owner", () => {
    const route = resolve({
      callerId: "@demo/insights",
      key: "stats",
      isHostKey: () => false,
    });
    expect(route.kind).toBe("own");
    expect(route.owner).toBe("@demo/insights");
    expect(route.localKey).toBe("stats");
    expect(route.fullKey).toBe("plugin:@demo/insights/stats");
    expect(route.granted).toBe(true);
  });

  it("bare own key probes process", () => {
    const route = resolve({
      callerId: "@demo/insights",
      key: "stats",
      isHostKey: () => false,
      isLocallyExposed: (owner, lk) =>
        owner === "@demo/insights" && lk === "stats",
    });
    expect(route.process).toBe("local");
  });

  it("bare own key with unscoped callerId", () => {
    const route = resolve({
      callerId: "sparkline",
      key: "count",
      isHostKey: () => false,
    });
    expect(route.kind).toBe("own");
    expect(route.owner).toBe("sparkline");
    expect(route.localKey).toBe("count");
    expect(route.fullKey).toBe("plugin:sparkline/count");
    expect(route.granted).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// kind: invalid — malformed plugin: keys
// ---------------------------------------------------------------------------

describe("kind: invalid", () => {
  it("plugin: with no slash is invalid", () => {
    const route = resolve({ key: "plugin:noslash" });
    expect(route.kind).toBe("invalid");
    expect(route.owner).toBeNull();
    expect(route.localKey).toBe("");
    expect(route.fullKey).toBe("plugin:noslash");
    expect(route.granted).toBe(false);
  });

  it("bare plugin: prefix is invalid", () => {
    const route = resolve({ key: "plugin:" });
    expect(route.kind).toBe("invalid");
    expect(route.owner).toBeNull();
    expect(route.localKey).toBe("");
    expect(route.granted).toBe(false);
  });

  it("plugin:@scope/name with no local key slash is invalid", () => {
    const route = resolve({ key: "plugin:@scope/name" });
    expect(route.kind).toBe("invalid");
    expect(route.granted).toBe(false);
  });

  it("invalid keys do not probe — probes never called", () => {
    const route = resolve({
      key: "plugin:noslash",
      checkGrant: throwingProbe("checkGrant"),
      isLocallyExposed: throwingProbe("isLocallyExposed"),
      isRemotelyKnown: throwingProbe("isRemotelyKnown"),
    });
    expect(route.kind).toBe("invalid");
    expect(route.process).toBe("unknown");
  });

  it("invalid keys have process: unknown", () => {
    const route = resolve({ key: "plugin:" });
    expect(route.process).toBe("unknown");
  });
});

// ---------------------------------------------------------------------------
// Scoped npm ids — plugin:@scope/name/localKey
// ---------------------------------------------------------------------------

describe("scoped npm ids", () => {
  it("plugin:@demo/insights/stats resolves owner @demo/insights, localKey stats", () => {
    const route = resolve({
      callerId: "other",
      key: "plugin:@demo/insights/stats",
      checkGrant: ALL_GRANTED,
    });
    expect(route.kind).toBe("foreign");
    expect(route.owner).toBe("@demo/insights");
    expect(route.localKey).toBe("stats");
    expect(route.fullKey).toBe("plugin:@demo/insights/stats");
  });

  it("scoped own key", () => {
    const route = resolve({
      callerId: "@lore/be",
      key: "plugin:@lore/be/cmd",
    });
    expect(route.kind).toBe("own");
    expect(route.owner).toBe("@lore/be");
    expect(route.localKey).toBe("cmd");
  });

  it("nested local key path with scoped id", () => {
    const route = resolve({
      callerId: "other",
      key: "plugin:@lore/be/deep/path",
      checkGrant: ALL_GRANTED,
    });
    expect(route.owner).toBe("@lore/be");
    expect(route.localKey).toBe("deep/path");
  });
});

// ---------------------------------------------------------------------------
// process probing: local / remote / unknown
// ---------------------------------------------------------------------------

describe("process probing", () => {
  it("returns local when isLocallyExposed matches", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:other/data",
      checkGrant: ALL_GRANTED,
      isLocallyExposed: IS_LOCAL,
    });
    expect(route.process).toBe("local");
  });

  it("returns remote when not local but isRemotelyKnown matches", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:other/data",
      checkGrant: ALL_GRANTED,
      isLocallyExposed: NOT_LOCAL,
      isRemotelyKnown: IS_REMOTE,
    });
    expect(route.process).toBe("remote");
  });

  it("returns unknown when neither probe matches", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:other/data",
      checkGrant: ALL_GRANTED,
      isLocallyExposed: NOT_LOCAL,
      isRemotelyKnown: NOT_REMOTE,
    });
    expect(route.process).toBe("unknown");
  });

  it("returns unknown when isRemotelyKnown is not provided", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:other/data",
      checkGrant: ALL_GRANTED,
      isLocallyExposed: NOT_LOCAL,
      isRemotelyKnown: undefined,
    });
    expect(route.process).toBe("unknown");
  });

  it("local takes precedence over remote", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:other/data",
      checkGrant: ALL_GRANTED,
      isLocallyExposed: IS_LOCAL,
      isRemotelyKnown: IS_REMOTE,
    });
    expect(route.process).toBe("local");
  });

  it("skips probing for denied foreign keys", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:other/data",
      checkGrant: NO_GRANTS,
      isLocallyExposed: throwingProbe("isLocallyExposed"),
      isRemotelyKnown: throwingProbe("isRemotelyKnown"),
    });
    expect(route.process).toBe("unknown");
  });

  it("skips probing for invalid keys", () => {
    const route = resolve({
      key: "plugin:noslash",
      isLocallyExposed: throwingProbe("isLocallyExposed"),
      isRemotelyKnown: throwingProbe("isRemotelyKnown"),
    });
    expect(route.process).toBe("unknown");
  });

  it("skips probing for host keys", () => {
    const route = resolve({
      key: "repository.branches",
      isHostKey: () => true,
      isLocallyExposed: throwingProbe("isLocallyExposed"),
      isRemotelyKnown: throwingProbe("isRemotelyKnown"),
    });
    expect(route.process).toBe("unknown");
  });
});

// ---------------------------------------------------------------------------
// wake: true for get, false for on
// ---------------------------------------------------------------------------

describe("wake", () => {
  it("wake is true for op: get", () => {
    const route = resolve({
      key: "plugin:other/data",
      op: "get",
      checkGrant: ALL_GRANTED,
    });
    expect(route.wake).toBe(true);
  });

  it("wake is false for op: on", () => {
    const route = resolve({
      key: "plugin:other/data",
      op: "on",
      checkGrant: ALL_GRANTED,
    });
    expect(route.wake).toBe(false);
  });

  it("wake is true for get on own key", () => {
    const route = resolve({
      callerId: "myPlugin",
      key: "plugin:myPlugin/state",
      op: "get",
    });
    expect(route.wake).toBe(true);
  });

  it("wake is false for on on own key", () => {
    const route = resolve({
      callerId: "myPlugin",
      key: "plugin:myPlugin/state",
      op: "on",
    });
    expect(route.wake).toBe(false);
  });

  it("wake is true for get on host key", () => {
    const route = resolve({
      key: "repository.branches",
      op: "get",
      isHostKey: () => true,
    });
    expect(route.wake).toBe(true);
  });

  it("wake is false for on on host key", () => {
    const route = resolve({
      key: "repository.branches",
      op: "on",
      isHostKey: () => true,
    });
    expect(route.wake).toBe(false);
  });

  it("wake is true for get on invalid key", () => {
    const route = resolve({ key: "plugin:noslash", op: "get" });
    expect(route.wake).toBe(true);
  });

  it("wake is false for on on invalid key", () => {
    const route = resolve({ key: "plugin:noslash", op: "on" });
    expect(route.wake).toBe(false);
  });

  it("wake is true for get on denied foreign key", () => {
    const route = resolve({
      key: "plugin:other/secret",
      op: "get",
      checkGrant: NO_GRANTS,
    });
    expect(route.wake).toBe(true);
    expect(route.granted).toBe(false);
  });

  it("wake is false for on on denied foreign key", () => {
    const route = resolve({
      key: "plugin:other/secret",
      op: "on",
      checkGrant: NO_GRANTS,
    });
    expect(route.wake).toBe(false);
    expect(route.granted).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// granted
// ---------------------------------------------------------------------------

describe("granted", () => {
  it("own keys are always granted", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:me/state",
    });
    expect(route.granted).toBe(true);
  });

  it("host keys are always granted", () => {
    const route = resolve({
      key: "repository.branches",
      isHostKey: () => true,
    });
    expect(route.granted).toBe(true);
  });

  it("bare own keys are always granted", () => {
    const route = resolve({
      callerId: "me",
      key: "stats",
      isHostKey: () => false,
    });
    expect(route.granted).toBe(true);
  });

  it("invalid keys are never granted", () => {
    const route = resolve({ key: "plugin:noslash" });
    expect(route.granted).toBe(false);
  });

  it("foreign key granted when checkGrant returns true", () => {
    const route = resolve({
      key: "plugin:other/data",
      checkGrant: ALL_GRANTED,
    });
    expect(route.granted).toBe(true);
  });

  it("foreign key denied when checkGrant returns false", () => {
    const route = resolve({
      key: "plugin:other/data",
      checkGrant: NO_GRANTS,
    });
    expect(route.granted).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Sparkline case (explicit acceptance test)
// ---------------------------------------------------------------------------

describe("sparkline case", () => {
  it("callerId @demo/insights, key stats, isHostKey false → own", () => {
    const route = resolveDataKey({
      callerId: "@demo/insights",
      key: "stats",
      op: "get",
      isHostKey: () => false,
      checkGrant: throwingProbe("checkGrant"),
      isLocallyExposed: NOT_LOCAL,
      isRemotelyKnown: NOT_REMOTE,
    });
    expect(route.kind).toBe("own");
    expect(route.owner).toBe("@demo/insights");
    expect(route.localKey).toBe("stats");
    expect(route.fullKey).toBe("plugin:@demo/insights/stats");
    expect(route.granted).toBe(true);
    expect(route.wake).toBe(true);
    expect(route.process).toBe("unknown");
  });

  it("sparkline on subscription does not wake", () => {
    const route = resolveDataKey({
      callerId: "@demo/insights",
      key: "stats",
      op: "on",
      isHostKey: () => false,
      checkGrant: throwingProbe("checkGrant"),
      isLocallyExposed: NOT_LOCAL,
    });
    expect(route.kind).toBe("own");
    expect(route.wake).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Edge cases
// ---------------------------------------------------------------------------

describe("edge cases", () => {
  it("fullKey is normalised for own plugin: keys", () => {
    const route = resolve({
      callerId: "me",
      key: "plugin:me/x",
    });
    expect(route.fullKey).toBe("plugin:me/x");
  });

  it("fullKey is the original key for host keys", () => {
    const route = resolve({
      key: "repository.branches",
      isHostKey: () => true,
    });
    expect(route.fullKey).toBe("repository.branches");
  });

  it("fullKey is the original key for invalid keys", () => {
    const route = resolve({ key: "plugin:noslash" });
    expect(route.fullKey).toBe("plugin:noslash");
  });

  it("fullKey is constructed for bare own keys", () => {
    const route = resolve({
      callerId: "sparkline",
      key: "count",
      isHostKey: () => false,
    });
    expect(route.fullKey).toBe("plugin:sparkline/count");
  });

  it("checkGrant receives the normalised fullKey for foreign keys", () => {
    let receivedKey: string | undefined;
    resolve({
      callerId: "me",
      key: "plugin:@demo/insights/stats",
      checkGrant: (fk) => {
        receivedKey = fk;
        return true;
      },
    });
    expect(receivedKey).toBe("plugin:@demo/insights/stats");
  });
});
