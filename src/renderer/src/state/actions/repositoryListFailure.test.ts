// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  classifyRepositoryListFailure,
  getListFailureKind,
} from "./repositoryListFailure";

describe("classifyRepositoryListFailure", () => {
  // Verbatim from SDK 0.14.0 for a DNS failure; a refused connection and a
  // connect timeout differ only in the host.
  it("classifies a transport failure as unreachable", () => {
    const result = classifyRepositoryListFailure(
      28,
      "Lore error 28: Disconnected from server\n    at lore-transport/src/grpc/mod.rs:701:36\n    at lore-transport/src/grpc/mod.rs:704:17 (gRPC connection to http://nonexistent.invalid:41337/ failed: transport error)\n    at lore-revision/src/repository/list.rs:32:6 (Failed to connect to remote repository lore://nonexistent.invalid)"
    );

    expect(result).toEqual({
      kind: "unreachable",
      message: "Lore error 28: Disconnected from server",
    });
  });

  it("classifies an unreachable server from the status alone", () => {
    expect(classifyRepositoryListFailure(28, "").kind).toBe("unreachable");
  });

  // The status is raced and may never arrive, so classification has to stand up
  // without it — otherwise the same failure behaves differently run to run.
  it("still classifies an unreachable server when the status never arrived", () => {
    const result = classifyRepositoryListFailure(
      undefined,
      "Disconnected from server"
    );

    expect(result.kind).toBe("unreachable");
  });

  it("classifies a missing token as needing login", () => {
    const result = classifyRepositoryListFailure(
      -1,
      "Failed to connect to remote repository lores://example.net: No token stored\n  at /Users/ci-user/work/Lore/lore-transport/src/connection.rs:242 - loading user token"
    );

    expect(result.kind).toBe("needsLogin");
  });

  // Narrowing the login retry must not drop the auth statuses lore reports:
  // missing one leaves a signed-out user at a dead end, not a login prompt.
  it("treats a not-authenticated status as needing login", () => {
    expect(classifyRepositoryListFailure(16, "request failed").kind).toBe(
      "needsLogin"
    );
  });

  // The old, wrong values these checks used to compare against, before Lore's
  // 2026-08-28 error code renumbering (12 -> 16, 7 -> 17).
  it("does not offer login for the old, stale not-authenticated value (12)", () => {
    expect(classifyRepositoryListFailure(12, "request failed").kind).not.toBe(
      "needsLogin"
    );
  });

  it("does not offer login for the old, stale not-authorized value (7)", () => {
    expect(classifyRepositoryListFailure(7, "request failed").kind).not.toBe(
      "needsLogin"
    );
  });

  // loreLoadRepository keys on this wording instead, so matching only "no token
  // stored" would break the login path on a lore upgrade — silently.
  it("treats lore's other not-authenticated wording as needing login", () => {
    expect(
      classifyRepositoryListFailure(-1, "lorecore::error: not authenticated")
        .kind
    ).toBe("needsLogin");
  });

  // Unclassified, an expired token was a dead end: the list failed with no
  // route back to authentication.
  it("treats a refused credential as needing login", () => {
    expect(
      classifyRepositoryListFailure(
        17,
        "Lore error 17: Not authorized to access repository\n    at /Users/ci-user/work/Lore/lore-transport/src/connection.rs:367:32\n    at /Users/ci-user/work/Lore/lore-revision/src/repository/list.rs:33:6 (Failed to connect to remote repository lores://example.net)"
      ).kind
    ).toBe("needsLogin");
  });

  // COMPLETE is raced and routinely lost here, so 17 must classify from the
  // message alone.
  it("treats a refused credential as needing login without a status", () => {
    expect(
      classifyRepositoryListFailure(
        undefined,
        "Lore error 17: Not authorized to access repository"
      ).kind
    ).toBe("needsLogin");
  });

  // Bare "not authorized" would match these; a login fixes none of them.
  it.each([
    "caller not authorized for linked repository",
    "not authorized for notifications",
    "Operation not authorized at current processing stage",
  ])("does not offer login for the unrelated error %j", (message) => {
    expect(classifyRepositoryListFailure(-1, message).kind).not.toBe(
      "needsLogin"
    );
  });

  // Order matters: a dead server can report an auth failure it never got far
  // enough to mean.
  it("prefers unreachable over login when both fingerprints are present", () => {
    expect(
      classifyRepositoryListFailure(
        28,
        "Disconnected from server: Not authorized to access repository"
      ).kind
    ).toBe("unreachable");
  });

  it("does not offer login for a server with no auth configured", () => {
    expect(
      classifyRepositoryListFailure(18, "no auth endpoint available").kind
    ).not.toBe("needsLogin");
  });

  it("strips the Rust source trail from the surfaced message", () => {
    const result = classifyRepositoryListFailure(
      -1,
      "Failed to connect to remote repository lores://example.com/: code: 'Internal error', message: \"protocol error: received message with invalid compression flag: 60\"\n  at /Users/ci-user/work/Lore/lore-transport/src/error.rs:6:1\n  at /Users/ci-user/work/Lore/lore-revision/src/repository/list.rs:33 - Failed to connect"
    );

    expect(result.message).toBe(
      "Failed to connect to remote repository lores://example.com/: code: 'Internal error', message: \"protocol error: received message with invalid compression flag: 60\""
    );
  });
});

describe("getListFailureKind", () => {
  it.each(["unreachable", "needsLogin", "other"] as const)(
    "reads %s from a serialized thunk rejection",
    (kind) => {
      expect(getListFailureKind({ message: "x", code: kind })).toBe(kind);
    }
  );

  it.each([undefined, null, "boom", { message: "x" }, { code: "bogus" }])(
    "returns undefined for %j",
    (error) => {
      expect(getListFailureKind(error)).toBeUndefined();
    }
  );
});
