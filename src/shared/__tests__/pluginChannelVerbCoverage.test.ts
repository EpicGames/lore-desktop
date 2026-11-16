// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Guards against a recurring defect class: a PluginChannelMessage verb that is
// declared in the union, routed and unit-tested, but has ZERO production
// senders — making the handler unreachable and its guarantee silently false.
//
// Three historical occurrences survived multiple review passes:
//   1. "data-get" — declared and handled, never sent.
//   2. "disposeForPlugin" — mainDataMirror function with no caller; now
//      wired into pluginChannel's notifyInflight teardown arm.
//   3. "rdata-sub-end" — declared, handled, and tested, but the
//      renderer never constructed the message, so mainDataMirror.handleSubEnd
//      was unreachable in production.
//
// knip cannot catch this: knip finds dead exports, not unwired verbs or
// uncalled internal functions. This test is the only automated defence.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

// ---------------------------------------------------------------------------
// 1. Derive the verb list from the source of truth
// ---------------------------------------------------------------------------

const REPO_ROOT = join(__dirname, "..", "..", "..");
const CHANNEL_TYPE_FILE = join(REPO_ROOT, "src", "shared", "pluginChannel.ts");

// Extract every `kind: "..."` literal from the PluginChannelMessage union.
// The type-member form ends with `;` (inside the union type alias). We
// capture the verb string from each occurrence.
const channelSource = readFileSync(CHANNEL_TYPE_FILE, "utf-8");
const verbRegex = /kind:\s*"([^"]+)"\s*[;,]/g;
const verbs: string[] = [];
let match: RegExpExecArray | null;
while ((match = verbRegex.exec(channelSource)) !== null) {
  if (!verbs.includes(match[1])) {
    verbs.push(match[1]);
  }
}

// ---------------------------------------------------------------------------
// 2. Collect production source files
// ---------------------------------------------------------------------------

const EXCLUDED_SEGMENTS = new Set([
  "__tests__",
  "node_modules",
  "dist",
  "coverage",
  "out",
  ".vite",
  "build",
]);

function isExcludedPath(filePath: string): boolean {
  const rel = relative(REPO_ROOT, filePath);
  const segments = rel.split(sep);
  for (const seg of segments) {
    if (EXCLUDED_SEGMENTS.has(seg)) return true;
  }
  if (rel.includes(".test.") || rel.includes(".spec.")) return true;
  return false;
}

function walkDir(dir: string): string[] {
  const results: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return results;
  }
  for (const entry of entries) {
    if (EXCLUDED_SEGMENTS.has(entry)) continue;
    const full = join(dir, entry);
    let stat;
    try {
      stat = statSync(full);
    } catch {
      continue;
    }
    if (stat.isDirectory()) {
      results.push(...walkDir(full));
    } else if (
      stat.isFile() &&
      (full.endsWith(".ts") || full.endsWith(".tsx"))
    ) {
      if (!isExcludedPath(full)) {
        results.push(full);
      }
    }
  }
  return results;
}

const scanDirs = [join(REPO_ROOT, "src"), join(REPO_ROOT, "packages")];
const productionFiles: string[] = [];
for (const dir of scanDirs) {
  productionFiles.push(...walkDir(dir));
}

// Exclude the type declaration file itself — its `kind: "x";` members are
// type annotations, not senders.
const channelTypeRelative = relative(REPO_ROOT, CHANNEL_TYPE_FILE);
const filteredFiles = productionFiles.filter(
  (f) => relative(REPO_ROOT, f) !== channelTypeRelative
);

// ---------------------------------------------------------------------------
// 3. Classify: find senders and handlers for each verb
// ---------------------------------------------------------------------------

// Read all production files once and concatenate per-file results.
const fileContents: Array<{ rel: string; content: string }> = [];
for (const f of filteredFiles) {
  try {
    fileContents.push({
      rel: relative(REPO_ROOT, f),
      content: readFileSync(f, "utf-8"),
    });
  } catch {
    // Unreadable file — skip.
  }
}

interface VerbResult {
  verb: string;
  senderFiles: string[];
  handlerFiles: string[];
}

function classifyVerbs(): VerbResult[] {
  return verbs.map((verb) => {
    const senderFiles: string[] = [];
    const handlerFiles: string[] = [];

    // SENDER: object-literal construction — `kind: "<verb>"` followed by
    // `,` or `}` or whitespace (NOT `;` which is the type-member form).
    // Also matches shorthand ordering where kind is not the first property.
    const senderPattern = new RegExp(
      `kind:\\s*"${escapeRegex(verb)}"\\s*[,}\\n\\r]`
    );

    // Also match `kind: "<verb>" as const` which appears in some send sites.
    const senderAsConstPattern = new RegExp(
      `kind:\\s*"${escapeRegex(verb)}"\\s+as\\s+const`
    );

    // HANDLER: dispatch on the verb — `case "<verb>":` or `kind === "<verb>"`.
    const handlerCasePattern = new RegExp(
      `case\\s+"${escapeRegex(verb)}"\\s*:`
    );
    const handlerEqualityPattern = new RegExp(
      `kind\\s*===\\s*"${escapeRegex(verb)}"`
    );
    // Also match `msg.kind === "<verb>"` and `.kind === "<verb>"` patterns.
    const handlerDotKindPattern = new RegExp(
      `\\.kind\\s*===\\s*"${escapeRegex(verb)}"`
    );

    for (const { rel, content } of fileContents) {
      if (senderPattern.test(content) || senderAsConstPattern.test(content)) {
        senderFiles.push(rel);
      }
      if (
        handlerCasePattern.test(content) ||
        handlerEqualityPattern.test(content) ||
        handlerDotKindPattern.test(content)
      ) {
        handlerFiles.push(rel);
      }
    }

    return { verb, senderFiles, handlerFiles };
  });
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ---------------------------------------------------------------------------
// 4. Tests
// ---------------------------------------------------------------------------

// Sanity-check: the regex must extract the expected number of verbs. A broken
// regex that matches nothing would let the test pass vacuously — which is
// worse than no test at all.
const EXPECTED_VERB_COUNT = 20;

describe("PluginChannelMessage verb coverage", () => {
  it("extracts a non-empty verb list from the source of truth", () => {
    expect(verbs.length).toBeGreaterThan(0);
  });

  it(`extracts exactly ${EXPECTED_VERB_COUNT} verbs (update this count when adding a verb)`, () => {
    expect(verbs).toHaveLength(EXPECTED_VERB_COUNT);
  });

  it("scans a non-trivial number of production files", () => {
    expect(filteredFiles.length).toBeGreaterThan(10);
  });

  const results = classifyVerbs();

  describe("every verb has at least one production SENDER", () => {
    it.each(results.map((r) => [r.verb, r]))(
      "%s",
      (_verb: string, result: unknown) => {
        const r = result as VerbResult;
        expect(r.senderFiles.length).toBeGreaterThan(
          0,
          `${r.verb}: declared and handled, but NO production sender — the handler is unreachable. ` +
            `Handler files: [${r.handlerFiles.join(", ")}]`
        );
      }
    );
  });

  describe("every verb has at least one production HANDLER", () => {
    it.each(results.map((r) => [r.verb, r]))(
      "%s",
      (_verb: string, result: unknown) => {
        const r = result as VerbResult;
        expect(r.handlerFiles.length).toBeGreaterThan(
          0,
          `${r.verb}: declared and sent, but NO production handler — the message is never processed. ` +
            `Sender files: [${r.senderFiles.join(", ")}]`
        );
      }
    );
  });
});
