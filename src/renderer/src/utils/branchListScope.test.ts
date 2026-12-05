// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { branchListGlobalArgs, branchListQueueKey } from "./branchListScope";

describe("branchListScope", () => {
  it("scopes global args to one location", () => {
    expect(branchListGlobalArgs("local")).toEqual({
      local: true,
      remote: false,
    });
    expect(branchListGlobalArgs("remote")).toEqual({
      local: false,
      remote: true,
    });
  });

  it("keys the queue by location and repository", () => {
    expect(branchListQueueKey("remote", "r1")).toBe("branchList:remote:r1");
    expect(branchListQueueKey("local", "r1")).toBe("branchList:local:r1");
  });
});
