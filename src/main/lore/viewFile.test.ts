// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { readFile, rm, stat } from "fs/promises";
import os from "os";
import path from "path";

import { cleanupViewFile, writeViewFile } from "./viewFile";

const VIEW_FILES_DIR = path.join(os.tmpdir(), "lore-desktop-view-files");

afterEach(async () => {
  await rm(VIEW_FILES_DIR, { recursive: true, force: true });
});

describe("writeViewFile", () => {
  it("writes the rules newline-joined, UTF-8, outside any working tree", async () => {
    const filePath = await writeViewFile(["**", "!/dirA", "!/dirA/**"]);

    expect(filePath).toMatch(/\.view$/);
    expect(filePath.startsWith(VIEW_FILES_DIR)).toBe(true);

    const content = await readFile(filePath, "utf8");
    expect(content).toBe("**\n!/dirA\n!/dirA/**");
  });

  it("writes an empty file for an empty rule set", async () => {
    const filePath = await writeViewFile([]);
    expect(await readFile(filePath, "utf8")).toBe("");
  });

  it("gives each call its own file, even with identical rules", async () => {
    const first = await writeViewFile(["/dirA"]);
    const second = await writeViewFile(["/dirA"]);
    expect(first).not.toBe(second);
  });

  it("refuses a rule set over the count cap", async () => {
    const rules = Array.from({ length: 2001 }, (_, i) => `/dir${i}`);
    await expect(writeViewFile(rules)).rejects.toThrow(/2000/);
  });

  it("refuses a rule containing a NUL byte", async () => {
    await expect(writeViewFile(["/dir\0A"])).rejects.toThrow(/NUL/);
  });

  it("refuses content over the byte-size cap", async () => {
    // One rule, comfortably over the 1,000,000-byte cap on its own.
    const hugeRule = "/".concat("a".repeat(1_000_001));
    await expect(writeViewFile([hugeRule])).rejects.toThrow(/limit/);
  });

  it("does not write anything to disk when a cap rejects the input", async () => {
    await expect(writeViewFile(["/dir\0A"])).rejects.toThrow();
    await expect(stat(VIEW_FILES_DIR)).rejects.toThrow();
  });
});

describe("cleanupViewFile", () => {
  it("deletes a file writeViewFile wrote", async () => {
    const filePath = await writeViewFile(["/dirA"]);
    await cleanupViewFile(filePath);
    await expect(readFile(filePath, "utf8")).rejects.toThrow();
  });

  it("is a no-op for undefined", async () => {
    await expect(cleanupViewFile(undefined)).resolves.toBeUndefined();
  });

  it("is a no-op for a path that is already gone", async () => {
    const filePath = await writeViewFile(["/dirA"]);
    await cleanupViewFile(filePath);
    await expect(cleanupViewFile(filePath)).resolves.toBeUndefined();
  });
});
