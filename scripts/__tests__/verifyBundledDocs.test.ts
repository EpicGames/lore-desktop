// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { verifyBundledDocs } from "../verifyBundledDocs.cjs";

const DATED_NOTICE = "# Notice\n\n*Effective date: December 1, 2026*\n";
const UNDATED_NOTICE = "# Notice\n\n*Effective date: [date of the release]*\n";

describe("verifyBundledDocs", () => {
  let resourcesDir: string;

  beforeEach(() => {
    resourcesDir = mkdtempSync(path.join(os.tmpdir(), "bundled-docs-"));
  });

  afterEach(() => {
    rmSync(resourcesDir, { recursive: true, force: true });
  });

  const write = (name: string, content: string) =>
    writeFileSync(path.join(resourcesDir, name), content);

  it("passes when the notice and the license are both packaged", () => {
    write("NOTICE.md", DATED_NOTICE);
    write("LICENSE", "MIT License\n");
    expect(() => verifyBundledDocs(resourcesDir, "release")).not.toThrow();
  });

  it("fails when the license the notice points to is not packaged", () => {
    write("NOTICE.md", DATED_NOTICE);
    expect(() => verifyBundledDocs(resourcesDir, "nightly")).toThrow(
      /LICENSE is missing or empty/
    );
  });

  it("fails when the notice is empty", () => {
    write("NOTICE.md", "");
    write("LICENSE", "MIT License\n");
    expect(() => verifyBundledDocs(resourcesDir, "nightly")).toThrow(
      /NOTICE\.md is missing or empty/
    );
  });

  it("fails a release whose notice still has the effective date placeholder", () => {
    write("NOTICE.md", UNDATED_NOTICE);
    write("LICENSE", "MIT License\n");
    expect(() => verifyBundledDocs(resourcesDir, "release")).toThrow(
      /effective date placeholder/
    );
  });

  it.each(["nightly", "rev", undefined])(
    "allows the placeholder in a %s build",
    (buildType) => {
      write("NOTICE.md", UNDATED_NOTICE);
      write("LICENSE", "MIT License\n");
      expect(() => verifyBundledDocs(resourcesDir, buildType)).not.toThrow();
    }
  );
});
