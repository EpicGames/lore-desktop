// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import {
  deriveRevisionTitle,
  type RevisionTitleSource,
} from "./deriveRevisionTitle";

// Deterministic i18n for the fallback titles.
vi.mock("@renderer/utils/i18n", () => ({
  default: {
    t: (key: string, opts: Record<string, string>) =>
      `${key}:${Object.values(opts).join(",")}`,
  },
}));

const ZERO_HASH = "0".repeat(64);

function makeSource(
  message: string | null,
  overrides: Partial<RevisionTitleSource> = {}
): RevisionTitleSource {
  return {
    parent: [ZERO_HASH, ZERO_HASH],
    metadata: { message },
    ...overrides,
  };
}

describe("deriveRevisionTitle", () => {
  it("uses the first line of the message as the title", () => {
    const { title, content } = deriveRevisionTitle(
      makeSource("first line\n\nbody paragraph")
    );
    expect(title).toBe("first line");
    expect(content).toBe("body paragraph");
  });

  it("returns the whole single-line message as the title with empty content", () => {
    const { title, content } = deriveRevisionTitle(makeSource("just a title"));
    expect(title).toBe("just a title");
    expect(content).toBe("");
  });

  it("falls back to a merge title when the message is empty and parent[1] is set", () => {
    const { title, mergeFrom, mergeTo } = deriveRevisionTitle(
      makeSource("", { parent: ["aaaaaaaa1111", "bbbbbbbb2222"] })
    );
    expect(mergeFrom).toBe("bbbbbbb");
    expect(mergeTo).toBe("aaaaaaa");
    expect(title).toBe("revisions.mergeTitle:bbbbbbb,aaaaaaa");
  });

  it("falls back to a revert title", () => {
    const { title, revertedFrom } = deriveRevisionTitle(
      makeSource(null, {
        metadata: { message: null, "reverted-from": "cccccccc3333" },
      })
    );
    expect(revertedFrom).toBe("ccccccc");
    expect(title).toBe("revisions.revertTitle:ccccccc");
  });

  it("falls back to a cherry-pick title", () => {
    const { title, cherryPickedFrom } = deriveRevisionTitle(
      makeSource(null, {
        metadata: { message: null, "cherry-picked-from": "dddddddd4444" },
      })
    );
    expect(cherryPickedFrom).toBe("ddddddd");
    expect(title).toBe("revisions.cherryPickTitle:ddddddd");
  });

  it("is empty when the message is empty and there are no fallbacks", () => {
    const { title } = deriveRevisionTitle(makeSource(null));
    expect(title).toBe("");
  });
});
