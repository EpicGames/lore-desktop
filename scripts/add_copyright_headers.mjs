#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Add the SPDX copyright and license header to source files that lack it, and
// replace the legacy "All Rights Reserved" header where it is still present.
// JSON files are skipped (JSON has no comment syntax). Idempotent and re-runnable.
//   node scripts/add_copyright_headers.mjs           # add or migrate headers
//   node scripts/add_copyright_headers.mjs --check    # exit 1 if any file lacks one (CI)
// Node built-ins only.

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const HEADER_LINES = [
  "SPDX-FileCopyrightText: 2026 Epic Games, Inc.",
  "SPDX-License-Identifier: MIT",
];

const LEGACY_HEADER_TEXT = "Copyright Epic Games, Inc. All Rights Reserved.";

// A file passes when its top lines name a copyright holder and the MIT license.
// The holder is not checked, so contributors' own copyright lines pass too.
const COPYRIGHT_MARKER = "SPDX-FileCopyrightText:";
const LICENSE_MARKER = "SPDX-License-Identifier: MIT";

// How many lines from the top a header may start below: a shebang or doctype,
// a blank line, and room for several copyright holders.
const HEADER_SCAN_LINES = 10;

// Extension -> how a header line is rendered as a comment for that file type.
// Only extensions listed here receive a header; everything else (e.g. .json) is skipped.
const COMMENT_STYLES = {
  ".ts": (t) => `// ${t}`,
  ".tsx": (t) => `// ${t}`,
  ".js": (t) => `// ${t}`,
  ".mjs": (t) => `// ${t}`,
  ".cjs": (t) => `// ${t}`,
  ".mts": (t) => `// ${t}`,
  ".cts": (t) => `// ${t}`,
  ".css": (t) => `/* ${t} */`,
  ".scss": (t) => `/* ${t} */`,
  ".html": (t) => `<!-- ${t} -->`,
};

// Directories never descended into: build output, vendored deps, generated assets, tooling.
// "docs" is skipped because the docs site assets are copied from Lore, which leaves them unstamped.
// ".github" is skipped because its workflow and action files are CI config, not app source.
const SKIP_DIRS = new Set([
  "docs",
  ".github",
  "node_modules",
  ".git",
  "out",
  "dist",
  "build",
  "coverage",
  "legal",
  "resources",
  "context",
  ".lore",
  ".claude",
  ".vscode",
  ".ua",
]);

// Repo root is the parent of this script's directory, so the tool works
// regardless of the cwd it is invoked from.
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");

function listFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      out.push(...listFiles(path.join(dir, entry.name)));
    } else if (entry.isFile()) {
      if (path.extname(entry.name) in COMMENT_STYLES) {
        out.push(path.join(dir, entry.name));
      }
    }
  }
  return out;
}

function topLines(content) {
  return content.split("\n", HEADER_SCAN_LINES);
}

function hasHeader(content) {
  const lines = topLines(content);
  return (
    lines.some((line) => line.includes(COPYRIGHT_MARKER)) &&
    lines.some((line) => line.includes(LICENSE_MARKER))
  );
}

function hasLegacyHeader(content) {
  return topLines(content).some((line) => line.includes(LEGACY_HEADER_TEXT));
}

// First line must stay first: shebang, HTML doctype, or XML declaration.
function isPreamble(line) {
  const trimmed = line.trimStart();
  return (
    /^#!/.test(trimmed) ||
    /^<!doctype/i.test(trimmed) ||
    /^<\?xml/i.test(trimmed)
  );
}

function renderHeader(ext) {
  return HEADER_LINES.map(COMMENT_STYLES[ext]);
}

function splitBom(content) {
  const hasBom = content.charCodeAt(0) === 0xfeff;
  return {
    bom: hasBom ? content.slice(0, 1) : "",
    body: hasBom ? content.slice(1) : content,
  };
}

// Replace the legacy header line in place with the SPDX lines.
function withMigratedHeader(content, ext) {
  const { bom, body } = splitBom(content);
  const lines = body.split("\n");
  const index = lines.findIndex(
    (line, i) => i < HEADER_SCAN_LINES && line.includes(LEGACY_HEADER_TEXT)
  );
  lines.splice(index, 1, ...renderHeader(ext));
  return bom + lines.join("\n");
}

function withNewHeader(content, ext) {
  const { bom, body } = splitBom(content);
  const endsWithNewline = body.endsWith("\n");
  const lines = body.split("\n");

  const preamble =
    lines.length && isPreamble(lines[0]) ? lines.splice(0, 1) : [];
  // Collapse leading blank lines so we never stack blanks after the header.
  while (lines.length && lines[0].trim() === "") lines.shift();

  const rebuilt = [...preamble, ...renderHeader(ext), "", ...lines].join("\n");
  const normalized =
    endsWithNewline && !rebuilt.endsWith("\n") ? `${rebuilt}\n` : rebuilt;
  return bom + normalized;
}

// Builds that layer non-MIT files onto this tree set INTERNAL_BUILD so their
// legacy header passes.
const ACCEPT_LEGACY_HEADER = process.env.INTERNAL_BUILD === "true";

function main() {
  const check = process.argv.slice(2).includes("--check");
  const files = listFiles(REPO_ROOT).sort();

  let added = 0;
  let migrated = 0;
  let present = 0;
  const missing = [];

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    if (
      hasHeader(content) ||
      (ACCEPT_LEGACY_HEADER && hasLegacyHeader(content))
    ) {
      present++;
      continue;
    }
    if (check) {
      missing.push(path.relative(REPO_ROOT, file));
      continue;
    }
    const ext = path.extname(file);
    if (hasLegacyHeader(content)) {
      fs.writeFileSync(file, withMigratedHeader(content, ext));
      migrated++;
    } else {
      fs.writeFileSync(file, withNewHeader(content, ext));
      added++;
    }
  }

  if (check) {
    if (missing.length) {
      console.error(
        `Missing SPDX copyright header in ${missing.length} file(s):`
      );
      for (const f of missing) console.error(`  ${f}`);
      console.error(`\nRun 'pnpm run copyright:generate' to fix.`);
      process.exit(1);
    }
    console.error(
      `All ${present} in-scope file(s) have the SPDX copyright header.`
    );
    return;
  }

  console.error(
    `Copyright headers: migrated ${migrated}, added ${added}, already present ${present}, scanned ${files.length}.`
  );
}

main();
