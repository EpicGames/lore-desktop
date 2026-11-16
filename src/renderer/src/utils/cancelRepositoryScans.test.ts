// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import { cancelRepositoryScans } from "./cancelRepositoryScans";

import type { ScannableRepository } from "./cancelRepositoryScans";

const loreCancel = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  (window as unknown as { api: { loreCancel: (id: string) => void } }).api = {
    loreCancel,
  };
});

const list = (
  ...entries: (ScannableRepository | undefined)[]
): Record<string, ScannableRepository | undefined> =>
  Object.fromEntries(entries.map((entry, index) => [`key-${index}`, entry]));

describe("cancelRepositoryScans", () => {
  it("cancels a matching repository's in-flight scan", () => {
    cancelRepositoryScans(
      list({ repositoryPath: "/a", scanCommandId: "scan-a" }),
      () => true
    );

    expect(loreCancel).toHaveBeenCalledExactlyOnceWith("scan-a");
  });

  // The predicate is how a repo switch spares the repository being opened.
  it("skips repositories the predicate rejects", () => {
    cancelRepositoryScans(
      list(
        { repositoryPath: "/a", scanCommandId: "scan-a" },
        { repositoryPath: "/b", scanCommandId: "scan-b" }
      ),
      (repository) => repository.repositoryPath !== "/b"
    );

    expect(loreCancel).toHaveBeenCalledExactlyOnceWith("scan-a");
  });

  it("ignores repositories with no scan in flight", () => {
    cancelRepositoryScans(
      list({ repositoryPath: "/a" }, { repositoryPath: "/b" }),
      () => true
    );

    expect(loreCancel).not.toHaveBeenCalled();
  });

  // The slice's list is Record<string, SliceRepository | undefined>, so holes
  // are part of the type and must not throw.
  it("tolerates undefined entries", () => {
    cancelRepositoryScans(
      list(undefined, { repositoryPath: "/b", scanCommandId: "scan-b" }),
      () => true
    );

    expect(loreCancel).toHaveBeenCalledExactlyOnceWith("scan-b");
  });

  it("cancels every matching repository", () => {
    cancelRepositoryScans(
      list(
        { repositoryPath: "/a", scanCommandId: "scan-a" },
        { repositoryPath: "/b", scanCommandId: "scan-b" }
      ),
      () => true
    );

    expect(loreCancel.mock.calls.flat()).toEqual(["scan-a", "scan-b"]);
  });
});
