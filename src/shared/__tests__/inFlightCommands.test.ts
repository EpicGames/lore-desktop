// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { parseInFlightSummary } from "../inFlightCommands";

const valid = {
  commandId: "a",
  command: "branchSwitch",
  repositoryPath: "/repo",
  phase: "working",
  trigger: "user",
  cancellable: false,
  startedAt: 5,
};

describe("parseInFlightSummary", () => {
  it("keeps well-formed commands and holders", () => {
    const holder = {
      command: "branchList",
      trigger: "background",
      startedAt: 1,
    };
    expect(
      parseInFlightSummary({ commands: [{ ...valid, lockHolders: [holder] }] })
    ).toEqual({ commands: [{ ...valid, lockHolders: [holder] }] });
  });

  it.each([null, undefined, "x", 5, [], {}, { commands: "x" }])(
    "yields an empty summary for %j",
    (raw) => {
      expect(parseInFlightSummary(raw)).toEqual({ commands: [] });
    }
  );

  it("drops malformed commands and holders, keeping the rest", () => {
    const parsed = parseInFlightSummary({
      commands: [
        { ...valid, phase: "bogus" },
        { ...valid, trigger: "robot" },
        { ...valid, startedAt: Infinity },
        { ...valid, commandId: 1 },
        { ...valid, commandId: "ok", lockHolders: [{ command: 1 }, "x"] },
      ],
    });
    expect(parsed.commands).toEqual([
      { ...valid, commandId: "ok", lockHolders: [] },
    ]);
  });

  it("does not accept inherited phase names", () => {
    expect(
      parseInFlightSummary({ commands: [{ ...valid, phase: "toString" }] })
    ).toEqual({ commands: [] });
  });
});
