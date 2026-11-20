// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdtempSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import { afterAll, describe, expect, it } from "vitest";

import { readFileHead } from "./readFileHead";

const dir = mkdtempSync(path.join(os.tmpdir(), "read-head-"));
const file = path.join(dir, "asset.uasset");
writeFileSync(file, Buffer.from("0123456789"));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("readFileHead", () => {
  it("reads only the first maxBytes of a longer file", async () => {
    expect((await readFileHead(file, 4)).toString()).toBe("0123");
  });

  it("reads all of a shorter file", async () => {
    expect((await readFileHead(file, 1024)).toString()).toBe("0123456789");
  });
});
