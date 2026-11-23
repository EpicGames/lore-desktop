// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  findSandboxViolations,
  verifyPreloadSandbox,
} from "../verifyPreloadSandbox.cjs";

describe("findSandboxViolations", () => {
  it("accepts the modules a sandboxed preload can require", () => {
    const source = [
      '"use strict";',
      'const electron = require("electron");',
      "const renderer = require('electron/renderer');",
      'const common = require("electron/common");',
    ].join("\n");
    expect(findSandboxViolations(source)).toEqual([]);
  });

  it("rejects the builtins Electron 45 refuses despite its docs", () => {
    expect(
      findSandboxViolations(
        'require("events");\nrequire("node:timers");\nrequire("url");'
      )
    ).toEqual([
      'require("events")',
      'require("node:timers")',
      'require("url")',
    ]);
  });

  it("rejects an externalised package", () => {
    expect(
      findSandboxViolations('const p = require("@electron-toolkit/preload");')
    ).toEqual(['require("@electron-toolkit/preload")']);
  });

  it("rejects Node builtins outside the sandbox set", () => {
    expect(
      findSandboxViolations(
        'const fs = require("fs");\nconst p = require("node:path");'
      )
    ).toEqual(['require("fs")', 'require("node:path")']);
  });

  it("rejects a require it cannot resolve statically", () => {
    expect(findSandboxViolations("const m = require(name);")).toEqual([
      "require(name) with a non-literal argument",
    ]);
  });

  it("rejects ES module output", () => {
    expect(
      findSandboxViolations('import { ipcRenderer } from "electron";')
    ).toEqual(["ES module syntax (sandboxed preloads must be CommonJS)"]);
  });

  it("ignores dynamic import() and words ending in require", () => {
    expect(
      findSandboxViolations("const x = import('./a.js'); mustRequire(1);")
    ).toEqual([]);
  });
});

describe("verifyPreloadSandbox", () => {
  let preloadDir: string;

  beforeEach(() => {
    preloadDir = mkdtempSync(path.join(os.tmpdir(), "preload-sandbox-"));
  });

  afterEach(() => {
    rmSync(preloadDir, { recursive: true, force: true });
  });

  it("passes a bundle that only requires electron", () => {
    writeFileSync(
      path.join(preloadDir, "index.js"),
      'const electron = require("electron");\n'
    );
    expect(() => verifyPreloadSandbox(preloadDir)).not.toThrow();
  });

  it("names the file and module that would fail in the sandbox", () => {
    writeFileSync(
      path.join(preloadDir, "index.js"),
      'const preload = require("@electron-toolkit/preload");\n'
    );
    expect(() => verifyPreloadSandbox(preloadDir)).toThrow(
      /index\.js: require\("@electron-toolkit\/preload"\)/
    );
  });

  it("fails when there is no bundle to check", () => {
    expect(() => verifyPreloadSandbox(preloadDir)).toThrow(/No preload bundle/);
  });
});
