// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  __resetReadScopesForTests,
  cancelReads,
  closeReadScope,
  isReadScopeOpen,
  isSameRepositoryPath,
  openReadScope,
  registerCancellableRead,
} from "./loreReadCancellation";

describe("loreReadCancellation", () => {
  beforeEach(() => {
    // Drain anything a previous test left registered.
    cancelReads("branchList");
    cancelReads("revisionHistory");
    vi.clearAllMocks();
  });

  it("passes the cancel reason to the read's abort, and none when omitted", () => {
    const withReason = vi.fn();
    const without = vi.fn();
    registerCancellableRead("branchList", {
      abort: withReason,
      repositoryPath: "/a",
    });
    cancelReads("branchList", undefined, "superseded");
    registerCancellableRead("branchList", {
      abort: without,
      repositoryPath: "/a",
    });
    cancelReads("branchList");

    expect(withReason).toHaveBeenCalledWith("superseded");
    expect(without).toHaveBeenCalledWith();
  });

  it("cancels every registered read in a domain", () => {
    const abortA = vi.fn();
    const abortB = vi.fn();
    registerCancellableRead("branchList", {
      abort: abortA,
      repositoryPath: "/a",
    });
    registerCancellableRead("branchList", {
      abort: abortB,
      repositoryPath: "/b",
    });

    cancelReads("branchList");

    expect(abortA).toHaveBeenCalledTimes(1);
    expect(abortB).toHaveBeenCalledTimes(1);
  });

  it("cancels only reads matching the predicate", () => {
    const abortA = vi.fn();
    const abortB = vi.fn();
    registerCancellableRead("revisionHistory", {
      abort: abortA,
      repositoryPath: "/a",
    });
    registerCancellableRead("revisionHistory", {
      abort: abortB,
      repositoryPath: "/b",
    });

    cancelReads(
      "revisionHistory",
      (read) => !isSameRepositoryPath(read.repositoryPath, "/b")
    );

    expect(abortA).toHaveBeenCalledTimes(1);
    expect(abortB).not.toHaveBeenCalled();
  });

  it("does not touch other domains", () => {
    const abort = vi.fn();
    registerCancellableRead("revisionHistory", {
      abort,
      repositoryPath: "/a",
    });

    cancelReads("branchList");

    expect(abort).not.toHaveBeenCalled();
  });

  it("never cancels an unregistered (settled) read", () => {
    const abort = vi.fn();
    const unregister = registerCancellableRead("branchList", {
      abort,
      repositoryPath: "/a",
    });

    unregister();
    cancelReads("branchList");

    expect(abort).not.toHaveBeenCalled();
  });

  it("a cancelled read is unregistered, so a second trigger cannot re-abort it", () => {
    const abort = vi.fn();
    registerCancellableRead("branchList", { abort, repositoryPath: "/a" });

    cancelReads("branchList");
    cancelReads("branchList");

    expect(abort).toHaveBeenCalledTimes(1);
  });

  it("unregister after a cancel is a safe no-op", () => {
    const abort = vi.fn();
    const unregister = registerCancellableRead("branchList", {
      abort,
      repositoryPath: "/a",
    });

    cancelReads("branchList");
    expect(() => unregister()).not.toThrow();
  });

  it("compares repository paths tolerant of trailing separators", () => {
    expect(isSameRepositoryPath("/repo/", "/repo")).toBe(true);
    expect(isSameRepositoryPath("/repo", "/repo")).toBe(true);
    expect(isSameRepositoryPath("/repo-a", "/repo-b")).toBe(false);
    // Windows separators
    expect(isSameRepositoryPath("C:\\repo\\", "C:\\repo")).toBe(true);
    expect(isSameRepositoryPath("C:\\repo-a", "C:\\repo-b")).toBe(false);
  });
});

describe("loreReadCancellation — surface scopes", () => {
  beforeEach(() => {
    cancelReads("branchList");
    cancelReads("revisionHistory");
    cancelReads("repositoryStatus");
    __resetReadScopesForTests();
    vi.clearAllMocks();
  });

  it("starts open, so a read before any navigation is admitted", () => {
    expect(isReadScopeOpen("branchExplorer")).toBe(true);
    const unregister = registerCancellableRead("revisionHistory", {
      abort: vi.fn(),
      repositoryPath: "/a",
      surface: "branchExplorer",
    });
    expect(unregister).not.toBeNull();
  });

  it("closing cancels the surface's reads across every domain", async () => {
    const history = vi.fn();
    const branches = vi.fn();
    registerCancellableRead("revisionHistory", {
      abort: history,
      repositoryPath: "/a",
      surface: "branchExplorer",
    });
    registerCancellableRead("branchList", {
      abort: branches,
      repositoryPath: "/a",
      surface: "branchExplorer",
    });

    closeReadScope("branchExplorer");

    expect(history).toHaveBeenCalledTimes(1);
    expect(branches).toHaveBeenCalledTimes(1);
  });

  it("closing spares other surfaces and unscoped reads", () => {
    const other = vi.fn();
    const unscoped = vi.fn();
    registerCancellableRead("revisionHistory", {
      abort: other,
      repositoryPath: "/a",
      surface: "revisionsPage",
    });
    registerCancellableRead("revisionHistory", {
      abort: unscoped,
      repositoryPath: "/a",
    });

    closeReadScope("branchExplorer");

    expect(other).not.toHaveBeenCalled();
    expect(unscoped).not.toHaveBeenCalled();
  });

  it("refuses registration while closed, and admits again once reopened", () => {
    closeReadScope("branchExplorer");
    const abort = vi.fn();
    expect(
      registerCancellableRead("revisionHistory", {
        abort,
        repositoryPath: "/a",
        surface: "branchExplorer",
      })
    ).toBeNull();
    // Refused, not cancelled — the caller never started anything to abort.
    expect(abort).not.toHaveBeenCalled();

    openReadScope("branchExplorer");
    expect(
      registerCancellableRead("revisionHistory", {
        abort,
        repositoryPath: "/a",
        surface: "branchExplorer",
      })
    ).not.toBeNull();
  });

  it("a refused read leaves nothing behind for a later sweep to abort", () => {
    closeReadScope("branchExplorer");
    const abort = vi.fn();
    registerCancellableRead("revisionHistory", {
      abort,
      repositoryPath: "/a",
      surface: "branchExplorer",
    });

    cancelReads("revisionHistory");

    expect(abort).not.toHaveBeenCalled();
  });
});
