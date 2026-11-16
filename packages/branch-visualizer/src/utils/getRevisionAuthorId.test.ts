// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { getRevisionAuthorId } from "./getRevisionAuthorId";

describe("getRevisionAuthorId", () => {
  it("prefers merged-by because CR merges record the service account as creator and committer", () => {
    expect(
      getRevisionAuthorId({
        "merged-by": "person",
        "created-by": "service-account",
        "committed-by": "service-account",
      })
    ).toBe("person");
  });

  it("falls back to created-by for direct commits without merged-by", () => {
    expect(
      getRevisionAuthorId({
        "merged-by": "",
        "created-by": "creator",
        "committed-by": "committer",
      })
    ).toBe("creator");
  });

  it("falls back to committed-by when merged-by and created-by are empty", () => {
    expect(
      getRevisionAuthorId({
        "merged-by": "",
        "created-by": "",
        "committed-by": "committer",
      })
    ).toBe("committer");
  });

  it("returns an empty string for missing metadata", () => {
    expect(getRevisionAuthorId(undefined)).toBe("");
    expect(getRevisionAuthorId({})).toBe("");
  });
});
