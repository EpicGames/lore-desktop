// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { GrantDenied } from "@lore-vcs/desktop-plugins-sdk";

import {
  AccessParseError,
  type GateDenial,
  makeGate,
  parseAccess,
  parsePluginKey,
} from "../accessGate";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function gate(
  pluginId: string,
  grants: readonly string[],
  onDenial?: (d: GateDenial) => void
) {
  return makeGate(
    { pluginId, grants: parseAccess(grants) },
    { onDenial: onDenial ?? (() => {}) }
  );
}

// ---------------------------------------------------------------------------
// parseAccess — grammar validation
// ---------------------------------------------------------------------------

describe("parseAccess", () => {
  describe("valid entries", () => {
    it("accepts data: host key", () => {
      expect(() => parseAccess(["data:repository.branches"])).not.toThrow();
    });

    it("accepts events: host key", () => {
      expect(() => parseAccess(["events:repository.opened"])).not.toThrow();
    });

    it("accepts call: host key (exact)", () => {
      expect(() => parseAccess(["call:repository.clone"])).not.toThrow();
    });

    it("accepts events: plugin key", () => {
      expect(() =>
        parseAccess(["events:plugin:other/branchCreated"])
      ).not.toThrow();
    });

    it("accepts call: plugin key (exact)", () => {
      expect(() => parseAccess(["call:plugin:other/doThing"])).not.toThrow();
    });

    it("accepts data: host wildcard", () => {
      expect(() => parseAccess(["data:repository.*"])).not.toThrow();
    });

    it("accepts events: host wildcard", () => {
      expect(() => parseAccess(["events:repository.*"])).not.toThrow();
    });

    it("accepts events: plugin wildcard", () => {
      expect(() => parseAccess(["events:plugin:other/*"])).not.toThrow();
    });

    it("accepts call:plugin:<id>/* (whole-suffix wildcard)", () => {
      expect(() => parseAccess(["call:plugin:other/*"])).not.toThrow();
    });

    it("accepts data:* (host-only wildcard)", () => {
      expect(() => parseAccess(["data:*"])).not.toThrow();
    });

    it("accepts events:* (host-only wildcard)", () => {
      expect(() => parseAccess(["events:*"])).not.toThrow();
    });

    it("accepts multiple entries", () => {
      expect(() =>
        parseAccess([
          "data:repository.branches",
          "events:repository.*",
          "call:plugin:other/*",
        ])
      ).not.toThrow();
    });

    it("accepts events: plugin wildcard with prefix", () => {
      expect(() => parseAccess(["events:plugin:other/branch*"])).not.toThrow();
    });
  });

  describe("unknown verb", () => {
    it("rejects unknown verb prefix", () => {
      expect(() => parseAccess(["read:repository.branches"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["read:repository.branches"])).toThrow(
        /unknown verb "read"/
      );
    });
  });

  describe("empty key", () => {
    it("rejects entry with empty key", () => {
      expect(() => parseAccess(["data:"])).toThrow(AccessParseError);
      expect(() => parseAccess(["data:"])).toThrow(/empty key/);
    });
  });

  describe("missing colon", () => {
    it("rejects bare string without colon", () => {
      expect(() => parseAccess(["repository.branches"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["repository.branches"])).toThrow(
        /missing verb prefix/
      );
    });
  });

  describe("embedded wildcard", () => {
    it("rejects embedded * in key", () => {
      expect(() => parseAccess(["data:repo*sitory.branches"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["data:repo*sitory.branches"])).toThrow(
        /wildcard '\*' must be trailing/
      );
    });
  });

  describe("trailing * on host call key", () => {
    it("rejects call:host.key*", () => {
      expect(() => parseAccess(["call:repository.*"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["call:repository.*"])).toThrow(
        /call grants for host keys do not support wildcards/
      );
    });

    it("rejects call:*", () => {
      expect(() => parseAccess(["call:*"])).toThrow(AccessParseError);
      expect(() => parseAccess(["call:*"])).toThrow(
        /call grants for host keys do not support wildcards/
      );
    });
  });

  describe("call:plugin:<id>/foo* (partial wildcard)", () => {
    it("rejects partial wildcard on call plugin key", () => {
      expect(() => parseAccess(["call:plugin:other/foo*"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["call:plugin:other/foo*"])).toThrow(
        /call grants only support whole-suffix wildcard/
      );
    });
  });

  describe("data:plugin:<id>/... (now supported)", () => {
    it("accepts data grant for plugin key", () => {
      expect(() => parseAccess(["data:plugin:other/someKey"])).not.toThrow();
    });

    it("accepts data grant for plugin wildcard", () => {
      expect(() => parseAccess(["data:plugin:other/*"])).not.toThrow();
    });

    it("rejects data:plugin:other/_secret (_-privacy)", () => {
      expect(() => parseAccess(["data:plugin:other/_secret"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["data:plugin:other/_secret"])).toThrow(
        /cannot grant access to private key/
      );
    });
  });

  describe("_-privacy: explicit foreign _-key grant", () => {
    it("rejects events:plugin:other/_secret", () => {
      expect(() => parseAccess(["events:plugin:other/_secret"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["events:plugin:other/_secret"])).toThrow(
        /cannot grant access to private key/
      );
    });

    it("rejects call:plugin:other/_secret", () => {
      expect(() => parseAccess(["call:plugin:other/_secret"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["call:plugin:other/_secret"])).toThrow(
        /cannot grant access to private key/
      );
    });

    it("rejects data:plugin:other/_secret (_-privacy)", () => {
      expect(() => parseAccess(["data:plugin:other/_secret"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["data:plugin:other/_secret"])).toThrow(
        /cannot grant access to private key/
      );
    });
  });

  describe("plugin-scoped wildcard with incomplete plugin id", () => {
    it("rejects events:plugin:* (bare plugin prefix)", () => {
      expect(() => parseAccess(["events:plugin:*"])).toThrow(AccessParseError);
      expect(() => parseAccess(["events:plugin:*"])).toThrow(
        /plugin-scoped wildcard requires a complete plugin:<id>\/ prefix/
      );
    });

    it("rejects events:plugin:@scope/* (scoped id missing second slash)", () => {
      expect(() => parseAccess(["events:plugin:@scope/*"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["events:plugin:@scope/*"])).toThrow(
        /plugin-scoped wildcard requires a complete plugin:<id>\/ prefix/
      );
    });

    it("accepts events:plugin:other/* (complete unscoped id)", () => {
      expect(() => parseAccess(["events:plugin:other/*"])).not.toThrow();
    });

    it("accepts events:plugin:@scope/name/* (complete scoped id)", () => {
      expect(() => parseAccess(["events:plugin:@scope/name/*"])).not.toThrow();
    });

    it("accepts events:plugin:other/branch.* (partial local-key wildcard)", () => {
      expect(() => parseAccess(["events:plugin:other/branch.*"])).not.toThrow();
    });

    it("call:plugin:<id>/* remains valid after the new check", () => {
      expect(() => parseAccess(["call:plugin:other/*"])).not.toThrow();
    });

    it("call:plugin:other/foo* still rejected by whole-suffix rule", () => {
      expect(() => parseAccess(["call:plugin:other/foo*"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["call:plugin:other/foo*"])).toThrow(
        /call grants only support whole-suffix wildcard/
      );
    });
  });

  describe("AccessParseError exposes entry and reason", () => {
    it("stores the offending entry", () => {
      try {
        parseAccess(["badverb:key"]);
        expect.fail("should have thrown");
      } catch (err) {
        expect(err).toBeInstanceOf(AccessParseError);
        expect((err as AccessParseError).entry).toBe("badverb:key");
      }
    });

    it("exposes reason without the 'Invalid grant' prefix", () => {
      try {
        parseAccess(["badverb:key"]);
        expect.fail("should have thrown");
      } catch (err) {
        expect(err).toBeInstanceOf(AccessParseError);
        const e = err as AccessParseError;
        expect(e.reason).toBe('unknown verb "badverb"');
        expect(e.reason).not.toContain("Invalid grant");
        expect(e.message).toContain("Invalid grant");
      }
    });
  });
});

// ---------------------------------------------------------------------------
// Wildcard matching
// ---------------------------------------------------------------------------

describe("wildcard matching", () => {
  it("events:repository.* matches repository.branches", () => {
    const g = gate("me", ["events:repository.*"]);
    expect(() => g.check("events", "repository.branches")).not.toThrow();
  });

  it("events:repository.* does not match repositoryX", () => {
    const g = gate("me", ["events:repository.*"]);
    expect(() => g.check("events", "repositoryX")).toThrow(GrantDenied);
  });

  it("events:repository.* does not match repository (no dot)", () => {
    const g = gate("me", ["events:repository.*"]);
    expect(() => g.check("events", "repository")).toThrow(GrantDenied);
  });

  it("data:* matches host keys", () => {
    const g = gate("me", ["data:*"]);
    expect(() => g.check("data", "repository.branches")).not.toThrow();
    expect(() => g.check("data", "anything")).not.toThrow();
  });

  it("data:* does NOT match plugin:other/x (plugin-boundary scoping)", () => {
    const g = gate("me", ["data:*"]);
    // Host-space wildcard must not cross the plugin: boundary.
    expect(() => g.check("data", "plugin:other/x")).toThrow(GrantDenied);
  });

  it("data:plugin:other/* matches plugin:other/x", () => {
    const g = gate("me", ["data:plugin:other/*"]);
    expect(() => g.check("data", "plugin:other/x")).not.toThrow();
  });

  it("data:plugin:other/* does NOT match plugin:other/_y (_-privacy)", () => {
    const g = gate("me", ["data:plugin:other/*"]);
    expect(() => g.check("data", "plugin:other/_y")).toThrow(GrantDenied);
  });

  it("data:plugin:other/* does NOT match plugin:other2/x", () => {
    const g = gate("me", ["data:plugin:other/*"]);
    expect(() => g.check("data", "plugin:other2/x")).toThrow(GrantDenied);
  });

  it("events:* does NOT match plugin:other/x (plugin-boundary scoping)", () => {
    const g = gate("me", ["events:*"]);
    expect(() => g.check("events", "plugin:other/x")).toThrow(GrantDenied);
  });

  it("events:plugin:other/* matches plugin:other/x", () => {
    const g = gate("me", ["events:plugin:other/*"]);
    expect(() => g.check("events", "plugin:other/x")).not.toThrow();
  });

  it("events:plugin:other/* does NOT match plugin:other2/x", () => {
    const g = gate("me", ["events:plugin:other/*"]);
    expect(() => g.check("events", "plugin:other2/x")).toThrow(GrantDenied);
  });

  it("events:plugin:other/* does NOT match plugin:other/_y (_-privacy)", () => {
    const g = gate("me", ["events:plugin:other/*"]);
    expect(() => g.check("events", "plugin:other/_y")).toThrow(GrantDenied);
  });

  it("call:plugin:other/* matches plugin:other/doThing", () => {
    const g = gate("me", ["call:plugin:other/*"]);
    expect(() => g.check("call", "plugin:other/doThing")).not.toThrow();
  });

  it("call:plugin:other/* does NOT match plugin:other/_private (_-privacy)", () => {
    const g = gate("me", ["call:plugin:other/*"]);
    expect(() => g.check("call", "plugin:other/_private")).toThrow(GrantDenied);
  });

  it("events:plugin:other/branch* matches plugin:other/branchCreated", () => {
    const g = gate("me", ["events:plugin:other/branch*"]);
    expect(() => g.check("events", "plugin:other/branchCreated")).not.toThrow();
  });

  it("events:plugin:other/branch* does NOT match plugin:other/commit", () => {
    const g = gate("me", ["events:plugin:other/branch*"]);
    expect(() => g.check("events", "plugin:other/commit")).toThrow(GrantDenied);
  });

  it("events:plugin:other/branch.* matches plugin:other/branch.updated", () => {
    const g = gate("me", ["events:plugin:other/branch.*"]);
    expect(() =>
      g.check("events", "plugin:other/branch.updated")
    ).not.toThrow();
  });

  it("events:plugin:other/branch.* does NOT match plugin:other/commit.x", () => {
    const g = gate("me", ["events:plugin:other/branch.*"]);
    expect(() => g.check("events", "plugin:other/commit.x")).toThrow(
      GrantDenied
    );
  });

  it("events:repo* matches repoOpened but not plugin:repo/x", () => {
    const g = gate("me", ["events:repo*"]);
    expect(() => g.check("events", "repoOpened")).not.toThrow();
    expect(() => g.check("events", "plugin:repo/x")).toThrow(GrantDenied);
  });
});

// ---------------------------------------------------------------------------
// _-privacy
// ---------------------------------------------------------------------------

describe("_-privacy", () => {
  it("wildcard skip: events:plugin:other/* skips _-keys", () => {
    const g = gate("me", ["events:plugin:other/*"]);
    expect(() => g.check("events", "plugin:other/_internal")).toThrow(
      GrantDenied
    );
  });

  it("own-prefix implicit access to own _-keys", () => {
    const g = gate("me", []);
    expect(() => g.check("events", "plugin:me/_secret")).not.toThrow();
    expect(() => g.check("call", "plugin:me/_private")).not.toThrow();
    expect(() => g.check("data", "plugin:me/_hidden")).not.toThrow();
  });

  it("data:plugin:other/* wildcard does NOT match _-prefixed key", () => {
    const g = gate("me", ["data:plugin:other/*"]);
    expect(() => g.check("data", "plugin:other/_secret")).toThrow(GrantDenied);
  });

  it("data:plugin:other/_secret cannot be granted (parse-time rejection)", () => {
    expect(() => parseAccess(["data:plugin:other/_secret"])).toThrow(
      AccessParseError
    );
    expect(() => parseAccess(["data:plugin:other/_secret"])).toThrow(
      /cannot grant access to private key/
    );
  });
});

// ---------------------------------------------------------------------------
// Own-prefix implicit access
// ---------------------------------------------------------------------------

describe("own-prefix implicit access", () => {
  it("allows data on own plugin key with empty grants", () => {
    const g = gate("myPlugin", []);
    expect(() => g.check("data", "plugin:myPlugin/state")).not.toThrow();
  });

  it("allows events on own plugin key with empty grants", () => {
    const g = gate("myPlugin", []);
    expect(() => g.check("events", "plugin:myPlugin/changed")).not.toThrow();
  });

  it("allows call on own plugin key with empty grants", () => {
    const g = gate("myPlugin", []);
    expect(() => g.check("call", "plugin:myPlugin/doStuff")).not.toThrow();
  });

  it("does NOT allow access to foreign plugin key with empty grants", () => {
    const g = gate("myPlugin", []);
    expect(() => g.check("events", "plugin:other/changed")).toThrow(
      GrantDenied
    );
  });

  it("does NOT allow access to host key with empty grants", () => {
    const g = gate("myPlugin", []);
    expect(() => g.check("data", "repository.branches")).toThrow(GrantDenied);
  });
});

// ---------------------------------------------------------------------------
// Denial: GrantDenied shape
// ---------------------------------------------------------------------------

describe("denial", () => {
  it("throws GrantDenied with correct properties", () => {
    const g = gate("myPlugin", []);
    try {
      g.check("data", "repository.branches");
      expect.fail("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(GrantDenied);
      const denied = err as GrantDenied;
      expect(denied.name).toBe("GrantDenied");
      expect(denied.pluginId).toBe("myPlugin");
      expect(denied.verb).toBe("data");
      expect(denied.key).toBe("repository.branches");
      expect(denied.grant).toBe("data:repository.branches");
      expect(denied.message).toContain("data:repository.branches");
      expect(denied.message).toContain("myPlugin");
    }
  });

  it("missingGrant is the exact <verb>:<key> form", () => {
    const g = gate("p", []);
    try {
      g.check("events", "plugin:other/x");
      expect.fail("should have thrown");
    } catch (err) {
      expect((err as GrantDenied).grant).toBe("events:plugin:other/x");
    }
  });

  it("onDenial is invoked with correct GateDenial payload", () => {
    const denials: GateDenial[] = [];
    const g = gate("p", [], (d) => denials.push(d));
    try {
      g.check("call", "repository.clone");
    } catch {
      // expected
    }
    expect(denials).toHaveLength(1);
    expect(denials[0]).toEqual({
      pluginId: "p",
      verb: "call",
      key: "repository.clone",
      missingGrant: "call:repository.clone",
    });
  });

  it("onDenial is invoked exactly once per denial", () => {
    let count = 0;
    const g = gate("p", [], () => count++);
    try {
      g.check("data", "x");
    } catch {
      // expected
    }
    expect(count).toBe(1);
  });

  it("onDenial is invoked before GrantDenied is thrown", () => {
    const order: string[] = [];
    const g = gate("p", [], () => order.push("onDenial"));
    try {
      g.check("data", "x");
    } catch {
      order.push("catch");
    }
    expect(order).toEqual(["onDenial", "catch"]);
  });
});

// ---------------------------------------------------------------------------
// plugin: scoping — exact grants for foreign plugin keys
// ---------------------------------------------------------------------------

describe("plugin: scoping with exact grants", () => {
  it("call:plugin:other/doThing allows that exact key", () => {
    const g = gate("me", ["call:plugin:other/doThing"]);
    expect(() => g.check("call", "plugin:other/doThing")).not.toThrow();
  });

  it("call:plugin:other/doThing does NOT allow plugin:other/doOther", () => {
    const g = gate("me", ["call:plugin:other/doThing"]);
    expect(() => g.check("call", "plugin:other/doOther")).toThrow(GrantDenied);
  });

  it("events:plugin:other/changed allows that exact key", () => {
    const g = gate("me", ["events:plugin:other/changed"]);
    expect(() => g.check("events", "plugin:other/changed")).not.toThrow();
  });

  it("exact grant does not cross verb boundaries", () => {
    const g = gate("me", ["events:plugin:other/changed"]);
    expect(() => g.check("call", "plugin:other/changed")).toThrow(GrantDenied);
  });
});

// ---------------------------------------------------------------------------
// Edge cases
// ---------------------------------------------------------------------------

describe("edge cases", () => {
  it("empty grants array produces valid ParsedAccess", () => {
    const parsed = parseAccess([]);
    expect(parsed.data.exact).toEqual(expect.objectContaining({}));
    expect(parsed.data.wildcards).toEqual([]);
    expect(parsed.events.exact).toEqual(expect.objectContaining({}));
    expect(parsed.events.wildcards).toEqual([]);
    expect(parsed.call.exact).toEqual(expect.objectContaining({}));
    expect(parsed.call.wildcards).toEqual([]);
  });

  it("stops on first invalid entry", () => {
    expect(() =>
      parseAccess(["data:repository.branches", "bad", "events:x"])
    ).toThrow(AccessParseError);
    try {
      parseAccess(["data:repository.branches", "bad", "events:x"]);
    } catch (err) {
      expect((err as AccessParseError).entry).toBe("bad");
    }
  });

  it("duplicate grants are harmless", () => {
    expect(() =>
      parseAccess(["data:repository.branches", "data:repository.branches"])
    ).not.toThrow();
  });

  it("plugin id with special characters works", () => {
    const g = gate("my-plugin_v2", []);
    expect(() =>
      g.check("events", "plugin:my-plugin_v2/changed")
    ).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// data verb: plugin-key grants (relaxation verification)
// ---------------------------------------------------------------------------

describe("data verb: plugin-key grants", () => {
  it("data:plugin:other/someKey exact grant allows that key", () => {
    const g = gate("me", ["data:plugin:other/someKey"]);
    expect(() => g.check("data", "plugin:other/someKey")).not.toThrow();
  });

  it("data:plugin:other/someKey does NOT allow plugin:other/otherKey", () => {
    const g = gate("me", ["data:plugin:other/someKey"]);
    expect(() => g.check("data", "plugin:other/otherKey")).toThrow(GrantDenied);
  });

  it("data:plugin:a/* does NOT match plugin:ab/x (plugin boundary)", () => {
    const g = gate("me", ["data:plugin:a/*"]);
    expect(() => g.check("data", "plugin:ab/x")).toThrow(GrantDenied);
  });

  it("data:repository.* does NOT match plugin:x/y (host-plugin boundary)", () => {
    const g = gate("me", ["data:repository.*"]);
    expect(() => g.check("data", "plugin:x/y")).toThrow(GrantDenied);
  });

  it("data: wildcards must be trailing", () => {
    expect(() => parseAccess(["data:repo*sitory.x"])).toThrow(AccessParseError);
    expect(() => parseAccess(["data:repo*sitory.x"])).toThrow(
      /wildcard '\*' must be trailing/
    );
  });

  it("own-prefix implicit allow works for data verb", () => {
    const g = gate("myPlugin", []);
    expect(() => g.check("data", "plugin:myPlugin/state")).not.toThrow();
    expect(() => g.check("data", "plugin:myPlugin/_private")).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// parsePluginKey — unit tests for the shared parser
// ---------------------------------------------------------------------------

describe("parsePluginKey", () => {
  it("parses unscoped plugin key", () => {
    expect(parsePluginKey("plugin:other/cmd")).toEqual({
      id: "other",
      localKey: "cmd",
    });
  });

  it("parses scoped plugin key", () => {
    expect(parsePluginKey("plugin:@lore/be/cmd")).toEqual({
      id: "@lore/be",
      localKey: "cmd",
    });
  });

  it("returns null for non-plugin key", () => {
    expect(parsePluginKey("repository.branches")).toBeNull();
  });

  it("returns null for plugin: with no slash", () => {
    expect(parsePluginKey("plugin:other")).toBeNull();
  });

  it("returns null for scoped id with no local key slash (plugin:@scope/name)", () => {
    expect(parsePluginKey("plugin:@scope/name")).toBeNull();
  });

  it("returns null for bare scoped prefix (plugin:@scope)", () => {
    expect(parsePluginKey("plugin:@scope")).toBeNull();
  });

  it("handles nested local key paths", () => {
    expect(parsePluginKey("plugin:@lore/be/deep/path")).toEqual({
      id: "@lore/be",
      localKey: "deep/path",
    });
  });
});

// ---------------------------------------------------------------------------
// Scoped npm ids — parsing, grants, wildcards, and privacy
// ---------------------------------------------------------------------------

describe("scoped npm plugin ids", () => {
  describe("parseAccess with scoped ids", () => {
    it("accepts call:plugin:@lore/be/* (scoped wildcard)", () => {
      expect(() => parseAccess(["call:plugin:@lore/be/*"])).not.toThrow();
    });

    it("accepts events:plugin:@lore/be/* (scoped wildcard)", () => {
      expect(() => parseAccess(["events:plugin:@lore/be/*"])).not.toThrow();
    });

    it("accepts call:plugin:@lore/be/cmd (scoped exact)", () => {
      expect(() => parseAccess(["call:plugin:@lore/be/cmd"])).not.toThrow();
    });

    it("accepts events:plugin:@lore/be/branchCreated (scoped exact)", () => {
      expect(() =>
        parseAccess(["events:plugin:@lore/be/branchCreated"])
      ).not.toThrow();
    });

    it("rejects call:plugin:@lore/be/foo* (scoped partial wildcard)", () => {
      expect(() => parseAccess(["call:plugin:@lore/be/foo*"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["call:plugin:@lore/be/foo*"])).toThrow(
        /call grants only support whole-suffix wildcard/
      );
    });

    it("rejects explicit _-key grant for scoped id", () => {
      expect(() => parseAccess(["events:plugin:@lore/be/_secret"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["events:plugin:@lore/be/_secret"])).toThrow(
        /cannot grant access to private key/
      );
    });

    it("rejects call:plugin:@lore/be/_secret (scoped _-key)", () => {
      expect(() => parseAccess(["call:plugin:@lore/be/_secret"])).toThrow(
        AccessParseError
      );
      expect(() => parseAccess(["call:plugin:@lore/be/_secret"])).toThrow(
        /cannot grant access to private key/
      );
    });
  });

  describe("wildcard matching with scoped ids", () => {
    it("call:plugin:@lore/be/* grants plugin:@lore/be/cmd", () => {
      const g = gate("me", ["call:plugin:@lore/be/*"]);
      expect(() => g.check("call", "plugin:@lore/be/cmd")).not.toThrow();
    });

    it("call:plugin:@lore/be/* does NOT grant plugin:@lore/other/cmd", () => {
      const g = gate("me", ["call:plugin:@lore/be/*"]);
      expect(() => g.check("call", "plugin:@lore/other/cmd")).toThrow(
        GrantDenied
      );
    });

    it("call:plugin:@lore/be/* does NOT grant plugin:@other/be/cmd", () => {
      const g = gate("me", ["call:plugin:@lore/be/*"]);
      expect(() => g.check("call", "plugin:@other/be/cmd")).toThrow(
        GrantDenied
      );
    });

    it("events:plugin:@lore/be/* does NOT match plugin:@lore/be/_secret (_-privacy)", () => {
      const g = gate("me", ["events:plugin:@lore/be/*"]);
      expect(() => g.check("events", "plugin:@lore/be/_secret")).toThrow(
        GrantDenied
      );
    });

    it("events:plugin:@lore/be/* vs plugin:@lore/bex/cmd → denied (prefix boundary)", () => {
      const g = gate("me", ["events:plugin:@lore/be/*"]);
      expect(() => g.check("events", "plugin:@lore/bex/cmd")).toThrow(
        GrantDenied
      );
    });
  });

  describe("own-prefix implicit access with scoped self id", () => {
    it("allows own _-key for scoped plugin id", () => {
      const g = gate("@lore/be", []);
      expect(() => g.check("events", "plugin:@lore/be/_own")).not.toThrow();
      expect(() => g.check("call", "plugin:@lore/be/_private")).not.toThrow();
      expect(() => g.check("data", "plugin:@lore/be/_hidden")).not.toThrow();
    });

    it("allows own public key for scoped plugin id", () => {
      const g = gate("@lore/be", []);
      expect(() => g.check("events", "plugin:@lore/be/changed")).not.toThrow();
    });

    it("does NOT allow foreign scoped key with empty grants", () => {
      const g = gate("@lore/be", []);
      expect(() => g.check("events", "plugin:@lore/other/changed")).toThrow(
        GrantDenied
      );
    });
  });
});
