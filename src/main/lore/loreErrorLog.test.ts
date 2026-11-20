// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag, LoreLogLevel } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it } from "vitest";

import {
  formatLoreError,
  formatLoreThrow,
  isErrorEvent,
  MAX_ARGS_SUMMARY_LENGTH,
  summarizeArgs,
} from "./loreErrorLog";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

const errorEvent = {
  tag: LoreEventTag.ERROR,
  tagName: "error",
  data: { errorType: 3, errorInner: "internal failure" },
} as unknown as LoreEvent;

const logErrorEvent = {
  tag: LoreEventTag.LOG,
  tagName: "log",
  data: {
    level: LoreLogLevel.ERROR,
    category: 0,
    timestamp: 0,
    location: "branch.rs:42",
    message: "merge aborted",
  },
} as unknown as LoreEvent;

const logInfoEvent = {
  tag: LoreEventTag.LOG,
  tagName: "log",
  data: {
    level: LoreLogLevel.INFO,
    category: 0,
    timestamp: 0,
    location: "branch.rs:10",
    message: "merging",
  },
} as unknown as LoreEvent;

const completeFailEvent = {
  tag: LoreEventTag.COMPLETE,
  tagName: "complete",
  data: { status: 1 },
} as unknown as LoreEvent;

const completeOkEvent = {
  tag: LoreEventTag.COMPLETE,
  tagName: "complete",
  data: { status: 0 },
} as unknown as LoreEvent;

const progressEvent = {
  tag: LoreEventTag.PROGRESS,
  tagName: "progress",
  data: { unused: 0 },
} as unknown as LoreEvent;

describe("isErrorEvent", () => {
  it("returns true for an ERROR event", () => {
    expect(isErrorEvent(errorEvent)).toBe(true);
  });

  it("returns true for a LOG event at ERROR level", () => {
    expect(isErrorEvent(logErrorEvent)).toBe(true);
  });

  it("returns false for a LOG event below ERROR level", () => {
    expect(isErrorEvent(logInfoEvent)).toBe(false);
  });

  it("returns true for a COMPLETE event with non-zero status", () => {
    expect(isErrorEvent(completeFailEvent)).toBe(true);
  });

  it("returns false for a COMPLETE event with zero status", () => {
    expect(isErrorEvent(completeOkEvent)).toBe(false);
  });

  it("returns false for unrelated events", () => {
    expect(isErrorEvent(progressEvent)).toBe(false);
  });
});

describe("summarizeArgs", () => {
  it("serializes args to JSON", () => {
    expect(summarizeArgs({ branchId: "main", force: true })).toBe(
      '{"branchId":"main","force":true}'
    );
  });

  it("renders undefined args as an empty object", () => {
    expect(summarizeArgs(undefined)).toBe("{}");
  });

  it("redacts the token passed to authLoginWithToken", () => {
    const summary = summarizeArgs({
      token: "lore_live_secret",
      tokenType: "api-key",
    });
    expect(summary).toBe('{"token":"[redacted]","tokenType":"api-key"}');
    expect(summary).not.toContain("lore_live_secret");
  });

  it("redacts credential keys in any casing or separator style, at any depth", () => {
    const summary = summarizeArgs({
      accessToken: "a",
      identity_token: "b",
      "api-key": "c",
      apiKey: "d",
      nested: { clientSecret: "e", password: "f", credentials: ["g"] },
      list: [{ Authorization: "h" }],
      branchId: "main",
    });
    for (const secret of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      expect(summary).not.toContain(`"${secret}"`);
    }
    expect(summary).toContain('"branchId":"main"');
  });

  it("keeps non-credential keys that merely contain a credential word", () => {
    expect(summarizeArgs({ tokenType: "eg1", passwordHint: "x" })).toBe(
      '{"tokenType":"eg1","passwordHint":"x"}'
    );
  });

  it("truncates oversized args and marks the cut", () => {
    const big = { blob: "x".repeat(5000) };
    const summary = summarizeArgs(big);
    expect(summary.length).toBeLessThanOrEqual(MAX_ARGS_SUMMARY_LENGTH + 16);
    expect(summary).toContain("…(truncated)");
  });

  it("survives values that cannot be JSON-serialized", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => summarizeArgs(circular)).not.toThrow();
  });
});

describe("formatLoreError", () => {
  const context = {
    commandId: "cmd-1",
    loreLibCall: "branchMerge",
    argsSummary: '{"branchId":"main"}',
  };

  it("includes command, commandId, and params", () => {
    const line = formatLoreError(context, errorEvent);
    expect(line).toContain("branchMerge");
    expect(line).toContain("cmd-1");
    expect(line).toContain('{"branchId":"main"}');
  });

  it("renders ERROR detail with errorType and errorInner", () => {
    const line = formatLoreError(context, errorEvent);
    expect(line).toContain("internal failure");
    expect(line).toContain("3");
  });

  it("renders LOG detail with location and message", () => {
    const line = formatLoreError(context, logErrorEvent);
    expect(line).toContain("branch.rs:42");
    expect(line).toContain("merge aborted");
  });

  it("renders COMPLETE detail with the failing status", () => {
    const line = formatLoreError(context, completeFailEvent);
    expect(line).toContain("status");
    expect(line).toContain("1");
  });
});

describe("formatLoreThrow", () => {
  const context = {
    commandId: "cmd-2",
    loreLibCall: "repositoryClone",
    argsSummary: '{"url":"x"}',
  };

  it("includes command, params, and the thrown error message", () => {
    const line = formatLoreThrow(context, new Error("boom"));
    expect(line).toContain("repositoryClone");
    expect(line).toContain('{"url":"x"}');
    expect(line).toContain("boom");
  });

  it("handles non-Error throwables", () => {
    const line = formatLoreThrow(context, "string failure");
    expect(line).toContain("string failure");
  });
});
