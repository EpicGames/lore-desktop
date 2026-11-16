// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { loreRevisionHistory } from "../../actions/loreRevisionHistory";
import { anyRevisionFetchUnconfirmed } from "../anyRevisionFetchUnconfirmed";

const fulfilledAction = loreRevisionHistory.fulfilled({ status: 0 }, "req-1", {
  repositoryPath: "/repo",
  repositoryId: "repo-id",
});

const abortedAction = loreRevisionHistory.rejected(
  Object.assign(new Error("aborted"), { name: "AbortError" }),
  "req-2",
  { repositoryPath: "/repo", repositoryId: "repo-id" }
);

const failedAction = loreRevisionHistory.rejected(
  new Error("network unreachable"),
  "req-3",
  { repositoryPath: "/repo", repositoryId: "repo-id" }
);

const settled = (value: unknown): PromiseSettledResult<unknown> => ({
  status: "fulfilled",
  value,
});

describe("anyRevisionFetchUnconfirmed", () => {
  it("returns false when every fetch fulfilled", () => {
    expect(
      anyRevisionFetchUnconfirmed([
        settled(fulfilledAction),
        settled(fulfilledAction),
      ])
    ).toBe(false);
  });

  it("returns true when a fetch was cancelled", () => {
    expect(
      anyRevisionFetchUnconfirmed([
        settled(fulfilledAction),
        settled(abortedAction),
      ])
    ).toBe(true);
  });

  it("returns true when a fetch failed for a real error", () => {
    expect(
      anyRevisionFetchUnconfirmed([
        settled(fulfilledAction),
        settled(failedAction),
      ])
    ).toBe(true);
  });

  it("returns true for a rejected dispatch promise", () => {
    expect(
      anyRevisionFetchUnconfirmed([
        { status: "rejected", reason: new Error("boom") },
      ])
    ).toBe(true);
  });
});
