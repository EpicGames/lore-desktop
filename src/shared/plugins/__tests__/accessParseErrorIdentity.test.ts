// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import {
  AccessParseError as ManifestAccessParseError,
  parseManifest,
} from "@lore-vcs/desktop-plugins-sdk/manifest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AccessParseError, parseAccess } from "../accessGate";

// The host reaches the grant parser through the SDK root entry while
// parseManifest reaches it through ./manifest. If those resolve to two module
// copies, parseManifest's `instanceof AccessParseError` stops recognising the
// error it needs to turn into an `invalid-access` result and rethrows instead.
describe("AccessParseError identity across SDK entries", () => {
  let tmpRoot: string;

  beforeEach(() => {
    tmpRoot = path.join(
      os.tmpdir(),
      `urc-access-identity-${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
    mkdirSync(tmpRoot, { recursive: true });
  });

  afterEach(() => {
    rmSync(tmpRoot, { recursive: true, force: true });
  });

  it("is one class through the root entry and ./manifest", () => {
    expect(AccessParseError).toBe(ManifestAccessParseError);
  });

  it("errors thrown by the host-side parser satisfy the manifest-side class", () => {
    expect(() => parseAccess(["bogus"])).toThrow(ManifestAccessParseError);
  });

  it("parseManifest reports an invalid grant instead of rethrowing", () => {
    writeFileSync(
      path.join(tmpRoot, "package.json"),
      JSON.stringify({
        name: "@urc/identity",
        version: "0.1.0",
        engines: { lore: "^0.1.0" },
        plugin: {
          main: "dist/main.js",
          access: ["data:plugin:@other/x/_hidden"],
        },
      })
    );

    const result = parseManifest(tmpRoot, "user");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("invalid-access");
    if (result.error.kind !== "invalid-access") return;
    expect(result.error.entry).toBe("data:plugin:@other/x/_hidden");
  });
});
