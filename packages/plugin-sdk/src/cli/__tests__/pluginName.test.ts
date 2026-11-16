// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { parsePluginId, validatePluginId } from "../pluginName";

const ACCEPTED: readonly { id: string; scope: string; name: string }[] = [
  { id: "@acme/my-plugin", scope: "acme", name: "my-plugin" },
  { id: "@a/b", scope: "a", name: "b" },
  { id: "@acme/my.plugin", scope: "acme", name: "my.plugin" },
  { id: "@acme/9lives", scope: "acme", name: "9lives" },
];

// Exact wording is user-facing copy and deliberately not asserted in full.
// `mentions` instead pins each case to the one explainInvalidPluginId branch it
// must reach: no fragment below appears in any other branch's message, so
// swapping two branches' wording fails here rather than passing a length check.
const REJECTED: readonly {
  id: string;
  why: string;
  mentions: readonly string[];
}[] = [
  {
    id: "@Acme/MyPlugin",
    why: "uppercase letters",
    mentions: ["lowercase", "uppercase"],
  },
  {
    id: "@acme/_private",
    why: "leading underscore in the name",
    mentions: ["name must start with"],
  },
  {
    id: "@acme/-leading",
    why: "leading hyphen in the name",
    mentions: ["name must start with"],
  },
  {
    id: "@acme/.hidden",
    why: "leading dot in the name",
    mentions: ["name must start with"],
  },
  {
    id: "@_scope/x",
    why: "leading underscore in the scope",
    mentions: ["scope must start with"],
  },
  { id: "my-plugin", why: "unscoped", mentions: ["scoped"] },
  { id: "@acme", why: "no separator", mentions: ["missing the /"] },
  {
    id: "@acme/sub/deep",
    why: "a second separator",
    mentions: ["exactly one /"],
  },
  { id: "@/x", why: "an empty scope", mentions: ["non-empty"] },
  { id: "@acme/", why: "an empty name", mentions: ["non-empty"] },
  {
    id: "@acme/x ",
    why: "trailing whitespace",
    mentions: ["may only contain"],
  },
  { id: "", why: "the empty string", mentions: ["scoped"] },
];

describe("validatePluginId", () => {
  it.each(ACCEPTED)("accepts $id", ({ id }) => {
    expect(validatePluginId(id)).toEqual({ ok: true });
  });

  it.each(REJECTED)("rejects $id — $why", ({ id, mentions }) => {
    const result = validatePluginId(id);
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.message.trim().length).toBeGreaterThan(0);
    for (const fragment of mentions) {
      expect(result.message).toContain(fragment);
    }
  });

  // Guards the fragments themselves: one that also appeared in another branch's
  // message would stop discriminating, and the per-case check above would
  // quietly weaken back into the length check it replaced. Several cases share a
  // branch (three reach the leading-character check on the name), so the bar is
  // "satisfied by exactly the cases carrying these fragments", not "by one".
  it("tags each rejection with fragments no other branch's message satisfies", () => {
    const messages = REJECTED.map(({ id }) => {
      const result = validatePluginId(id);
      return result.ok ? "" : result.message;
    });

    for (const { mentions } of REJECTED) {
      const key = mentions.join("|");
      const sharing = REJECTED.filter(
        (other) => other.mentions.join("|") === key
      ).length;
      const satisfying = messages.filter((message) =>
        mentions.every((fragment) => message.includes(fragment))
      ).length;

      expect(satisfying).toBe(sharing);
    }
  });
});

describe("parsePluginId", () => {
  it.each(ACCEPTED)("splits $id into scope and name", ({ id, scope, name }) => {
    expect(parsePluginId(id)).toEqual({ scope, name });
  });

  it.each(REJECTED)(
    "returns undefined for $id — $why, and does not throw",
    ({ id }) => {
      expect(() => parsePluginId(id)).not.toThrow();
      expect(parsePluginId(id)).toBeUndefined();
    }
  );
});
