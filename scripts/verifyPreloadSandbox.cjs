// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Checks the built preload can load in a sandboxed renderer. A sandboxed
// preload gets a polyfilled `require` that only resolves the modules below and
// cannot run ES modules; anything else throws when the window opens, which no
// build step would otherwise catch.

const fs = require("fs");
const path = require("path");

// Electron's docs also list events, timers and url, but on Electron 45 a
// sandboxed preload's require throws "module not found" for them.
const ALLOWED = new Set(["electron", "electron/renderer", "electron/common"]);

const REQUIRE_CALL = /\brequire\s*\(\s*([^)]*?)\s*\)/g;
const STRING_LITERAL = /^(["'`])([^"'`]*)\1$/;
const ESM_SYNTAX = /^\s*(import\s[^(]|import\{|export\s)/m;

function findSandboxViolations(source) {
  const violations = [];
  if (ESM_SYNTAX.test(source)) {
    violations.push("ES module syntax (sandboxed preloads must be CommonJS)");
  }
  for (const match of source.matchAll(REQUIRE_CALL)) {
    const literal = STRING_LITERAL.exec(match[1]);
    if (!literal) {
      violations.push(`require(${match[1]}) with a non-literal argument`);
    } else if (!ALLOWED.has(literal[2])) {
      violations.push(`require("${literal[2]}")`);
    }
  }
  return violations;
}

function verifyPreloadSandbox(preloadDir) {
  const files = fs
    .readdirSync(preloadDir, { recursive: true })
    .map(String)
    .filter((f) => /\.(c|m)?js$/.test(f));
  if (files.length === 0) {
    throw new Error(`No preload bundle found in ${preloadDir}.`);
  }
  const problems = [];
  for (const file of files) {
    const source = fs.readFileSync(path.join(preloadDir, file), "utf8");
    for (const violation of findSandboxViolations(source)) {
      problems.push(`${file}: ${violation}`);
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `The preload bundle cannot load in a sandboxed renderer:\n  ${problems.join("\n  ")}\nBundle the dependency into the preload instead of externalising it.`
    );
  }
}

module.exports = { findSandboxViolations, verifyPreloadSandbox };

if (require.main === module) {
  try {
    verifyPreloadSandbox(path.resolve(__dirname, "..", "out", "preload"));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
