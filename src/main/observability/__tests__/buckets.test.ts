// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { branchesBucket, filesBucket, revisionsBucket } from "../buckets";

const invalid = [undefined, NaN, -1, Infinity, -Infinity];

describe("filesBucket", () => {
  it.each([
    [0, "<1k"],
    [999, "<1k"],
    [1_000, "1k-10k"],
    [9_999, "1k-10k"],
    [10_000, "10k-100k"],
    [99_999, "10k-100k"],
    [100_000, "100k-1M"],
    [999_999, "100k-1M"],
    [1_000_000, ">1M"],
    [50_000_000, ">1M"],
  ])("%d is %s", (n, bucket) => {
    expect(filesBucket(n)).toBe(bucket);
  });

  it.each(invalid)("%s is unknown", (n) => {
    expect(filesBucket(n)).toBe("unknown");
  });
});

describe("revisionsBucket", () => {
  it.each([
    [0, "<1k"],
    [999, "<1k"],
    [1_000, "1k-10k"],
    [9_999, "1k-10k"],
    [10_000, "10k-100k"],
    [99_999, "10k-100k"],
    [100_000, ">100k"],
    [5_000_000, ">100k"],
  ])("%d is %s", (n, bucket) => {
    expect(revisionsBucket(n)).toBe(bucket);
  });

  it.each(invalid)("%s is unknown", (n) => {
    expect(revisionsBucket(n)).toBe("unknown");
  });
});

describe("branchesBucket", () => {
  it.each([
    [0, "<10"],
    [9, "<10"],
    [10, "10-100"],
    [99, "10-100"],
    [100, "100-1k"],
    [999, "100-1k"],
    [1_000, ">1k"],
    [20_000, ">1k"],
  ])("%d is %s", (n, bucket) => {
    expect(branchesBucket(n)).toBe(bucket);
  });

  it.each(invalid)("%s is unknown", (n) => {
    expect(branchesBucket(n)).toBe("unknown");
  });
});
