// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  createRepoArgs,
  errorMessageFromRejection,
  parseServerError,
} from "./loreRepositoryCreate";

// Mirrors the real server message for a remote-only repo whose name is
// already taken (ref 19391): the detail arrives in errorInner, wrapped in
// gRPC/Rust noise. Identifiers are anonymized.
const REAL_ALREADY_TAKEN =
  `creating repository on server: status: 'Some entity that we attempted to create already exists', ` +
  `self: "Repository test-org/test-repo already exist with id ` +
  `019e8ee9f07c7b92a31f5f2522e05fbf which does not match 019e8ef1ffa57dd1865616b9595fda5a", ` +
  `metadata: {"content-type": "application/grpc", "date": "Wed, 03 Jun 2026 19:24:44 GMT"}`;

describe("parseServerError", () => {
  it("maps the real already-taken server message to friendly copy", () => {
    expect(parseServerError(REAL_ALREADY_TAKEN)).toBe(
      "This repository name is already taken."
    );
  });

  it("handles the unquoted camelCase gRPC code form", () => {
    expect(
      parseServerError(
        'creating repository on server: status: AlreadyExists, message: "..."'
      )
    ).toBe("This repository name is already taken.");
  });

  it("returns the status text for other gRPC statuses", () => {
    expect(
      parseServerError(
        "creating repository on server: status: 'PermissionDenied', self: \"...\""
      )
    ).toBe("PermissionDenied");
  });

  it("strips the trailing ' | <ErrorVariant>(...)' suffix", () => {
    expect(
      parseServerError(
        "creating repository on server: status: 'PermissionDenied' | SomeVariant(1)"
      )
    ).toBe("PermissionDenied");
  });

  it("falls back to the leading segment when there is no status pattern", () => {
    expect(parseServerError("Invalid repository path, extra noise")).toBe(
      "Invalid repository path"
    );
  });
});

describe("createRepoArgs", () => {
  // Regression (ref 20673): the native lib requires a host-bearing
  // repositoryUrl even offline. Offline create must still pass the URL and set
  // the offline global arg.
  it("passes the url, offline flag and identity for local-only repos", () => {
    const args = createRepoArgs(
      "/repos/my-repo",
      "lores://localhost/my-repo",
      undefined,
      true
    );
    // identity persists to config.toml so later commits don't fail with
    // "No commit identity configured".
    expect(args.loreGlobalArgs).toEqual({ offline: true, identity: "local" });
    expect(args.loreLibArgs.repositoryUrl).toBe("lores://localhost/my-repo");
  });

  it("omits the offline flag for remote repos", () => {
    const args = createRepoArgs(
      "/repos/my-repo",
      "urcs://host/org/my-repo",
      "desc",
      false
    );
    expect(args.loreGlobalArgs).toBeUndefined();
    expect(args.loreLibArgs.repositoryUrl).toBe("urcs://host/org/my-repo");
    expect(args.loreLibArgs.description).toBe("desc");
  });
});

describe("errorMessageFromRejection", () => {
  it("parses the synthesized reason (ref 19391)", () => {
    // Regression: main synthesizes the gRPC blob into the rejection's message;
    // parsing it must yield the friendly copy rather than the raw blob.
    expect(errorMessageFromRejection(new Error(REAL_ALREADY_TAKEN))).toBe(
      "This repository name is already taken."
    );
  });

  it("falls back to a generic message when the rejection has no message", () => {
    expect(errorMessageFromRejection(new Error())).toBe(
      "Failed to create repository"
    );
  });

  it("falls back to a generic message for non-Error rejections", () => {
    expect(errorMessageFromRejection("some string")).toBe(
      "Failed to create repository"
    );
  });
});
