#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// SPDX-grouped third-party licenses bundle (default
// <repo>/resources/THIRD_PARTY_LICENSES.txt) from the prod closure, which
// electron-builder ships as node_modules, plus every package the main,
// preload, renderer and plugin builds inlined (see bundledPackages.mjs), plus
// the fonts those builds bundle (see lib/bundledFonts.mjs).
// Runs as part of every platform build, after electron-vite build; the output
// is not committed. Fails on a rejected or unresolvable license.
//   node bundle_licenses.mjs [--output <path>]

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import {
  readJSON,
  walkDependencies,
  runPnpmList,
  shouldIgnore,
  LICENSES_CONFIG_FILENAME,
  die,
} from "./lib/shippedDependencies.mjs";
import {
  MANIFEST_DIR,
  SHIPPED_FILE,
  readManifests,
} from "./bundledPackages.mjs";
import cliOnlyDeps from "./cliOnlyDeps.cjs";
import { bundledFontLicenses } from "./lib/bundledFonts.mjs";

const DEFAULT_OUTPUT = "resources/THIRD_PARTY_LICENSES.txt"; // relative to repo root
// Not electron: its runtime is covered by the LICENSES.chromium.html note, and
// its install toolchain (@electron/get, got, …) never ships.
const DEFAULT_ALWAYS_INCLUDE = [];
// electron-vite builds that must have written a manifest. Plugin manifests are
// optional: a build without build:plugins ships no plugin bundles.
const REQUIRED_BUNDLES = ["main", "preload", "renderer"];

// Notices a package passes on for code it incorporates (Apache-2.0 NOTICE,
// Microsoft's ThirdPartyNotices). Reproduced verbatim after the license groups.
const NOTICE_FILE_CANDIDATES = [
  "thirdpartynotices.txt",
  "thirdpartynotices.md",
  "thirdpartynotices",
  "third-party-notices.txt",
  "third_party_notices.txt",
  "notice",
  "notice.txt",
  "notice.md",
];

const LICENSE_FILE_CANDIDATES = [
  "license",
  "license.txt",
  "license.md",
  "license.markdown",
  "license-mit",
  "license-apache",
  "licence",
  "licence.txt",
  "licence.md",
  "licence.markdown",
  "copying",
  "copying.txt",
];

// Election order for a dual/multi SPDX expression (lowest attribution burden
// first; Apache-2.0 per Legal). Non-approved licenses absent → "MIT OR WTFPL" → MIT.
const ELECTION_PREFERENCE = [
  "Apache-2.0",
  "Unlicense",
  "BSL-1.0",
  "Zlib",
  "ISC",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "MIT-CMU",
  "NCSA",
  "PSF-2.0",
  "Python-2.0",
  "OFL-1.1",
  "MIT",
];

// Copyleft families Epic rejects (marketplace rule 2.2.f + CPL/EUPL, same class).
// "MIT OR GPL" elects MIT and passes; "MIT AND GPL" rejects (see isExpressionRejected).
const REJECTED_PREFIXES = [
  "GPL-",
  "LGPL-",
  "AGPL-",
  "EPL-",
  "CPL-",
  "EUPL-",
  "GPLV",
  "LGPLV",
  "AGPLV",
  "SSPL",
];
const REJECTED_EXACT = new Set([
  "GPL",
  "LGPL",
  "AGPL",
  "EPL",
  "MS-PL",
  "MS-RL",
  "MSPL",
  "SSPL-1.0",
]);

function stripParens(s) {
  return s.trim().replace(/^[()]+|[()]+$/g, "");
}

function isRejected(spdx) {
  const s = stripParens((spdx || "").toUpperCase());
  if (REJECTED_EXACT.has(s)) return true;
  return REJECTED_PREFIXES.some((p) => s.startsWith(p));
}

function electSpdx(licenseExpr) {
  const expr = stripParens(licenseExpr || "UNKNOWN");
  const options = [];
  for (const o of expr.split(/\s+(?:OR|AND)\s+/)) {
    if (o.trim()) options.push(stripParens(o));
  }
  if (options.length <= 1) return options.length ? options[0] : "UNKNOWN";
  for (const pref of ELECTION_PREFERENCE)
    if (options.includes(pref)) return pref;
  return options[0];
}

function isExpressionRejected(licenseExpr) {
  // AND conjoins obligations — every term binds — so reject if any conjunct
  // resolves (after its own OR-election) to a rejected license.
  const expr = stripParens(licenseExpr || "");
  if (!expr) return false;
  return expr.split(/\s+AND\s+/).some((conj) => isRejected(electSpdx(conj)));
}

// First file in installPath matching `candidates` (case-insensitive) →
// { file, text }, or null. Text is copied verbatim apart from newlines.
function diskFile(installPath, candidates) {
  if (!installPath) return null;
  let entries;
  try {
    entries = fs.readdirSync(installPath);
  } catch {
    return null;
  }
  const lower = new Map();
  for (const e of entries) lower.set(e.toLowerCase(), e); // last wins on case collision
  for (const cand of candidates) {
    const real = lower.get(cand);
    if (real) {
      const buf = fs.readFileSync(path.join(installPath, real));
      let text;
      try {
        text = new TextDecoder("utf-8", {
          fatal: true,
          ignoreBOM: true,
        }).decode(buf);
      } catch {
        text = buf.toString("latin1");
      }
      return {
        file: real,
        text: text.replace(/\r\n/g, "\n").replace(/\r/g, "\n"),
      }; // universal newlines
    }
  }
  return null;
}

function diskLicenseText(installPath) {
  return diskFile(installPath, LICENSE_FILE_CANDIDATES)?.text ?? null;
}

function declaredLicense(installPath) {
  const pkg = readJSON(path.join(installPath || "", "package.json"));
  if (pkg === null) return null;
  const lic = pkg.license;
  if (typeof lic === "string" && lic.trim()) return lic.trim();
  if (lic && typeof lic === "object" && lic.type)
    return String(lic.type).trim() || null;
  const arr = pkg.licenses;
  if (Array.isArray(arr)) {
    const types = arr
      .filter((x) => x && typeof x === "object" && x.type)
      .map((x) => String(x.type).trim());
    if (types.length) return types.join(" OR ");
  }
  return null;
}

function projectName(config) {
  // No version in the header: the notice is a function of the shipped
  // dependency set, not of the app version.
  return (
    (config.product && config.product.name) ||
    (config.pnpm && config.pnpm.filter) ||
    "Application"
  );
}

// Codepoint order (not locale-aware), with a case-insensitive variant.
const byCodepoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byLower = (a, b) => {
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  return la < lb ? -1 : la > lb ? 1 : byCodepoint(a, b);
};

function rstripNewlines(s) {
  return s.replace(/\n+$/, "");
}

function licenseGroup(groups, spdx) {
  let bucket = groups.get(spdx);
  if (!bucket) {
    bucket = { texts: new Map(), nofile: [] };
    groups.set(spdx, bucket);
  }
  return bucket;
}

function addLicenseText(bucket, text, component) {
  const tkey = rstripNewlines(text) + "\n";
  let set = bucket.texts.get(tkey);
  if (!set) {
    set = new Set();
    bucket.texts.set(tkey, set);
  }
  set.add(component);
}

function groupSize(bucket) {
  let n = 0;
  for (const set of bucket.texts.values()) n += set.size;
  return n + bucket.nofile.length;
}

// Walk the closure → {text, rejected, unresolved, counts}. Writes nothing.
function buildBundle(config, repoRoot, pnpmCfg) {
  const pnpmCwd = path.resolve(repoRoot, pnpmCfg.cwd ?? ".");
  const alwaysInclude = pnpmCfg.alwaysInclude ?? DEFAULT_ALWAYS_INCLUDE;
  const projects = runPnpmList(pnpmCfg.filter, pnpmCwd, "Infinity");
  if (!projects.length) die("No projects matched the filter.");

  const cache = {};
  const walkOpts = {
    ignoredDeps: pnpmCfg.ignoredDependencies ?? [],
    ignoredPrefixes: pnpmCfg.ignoredPrefixes ?? [],
    alwaysInclude,
    traverseIgnored: true,
    backfill: false,
  };
  for (const project of projects) {
    if (project.dependencies)
      walkDependencies(project.dependencies, walkOpts, null, cache);
  }

  const bundled = readManifests(repoRoot);
  const missing = REQUIRED_BUNDLES.filter((s) => !bundled.sources.includes(s));
  if (missing.length) {
    die(
      `No ${MANIFEST_DIR}/ manifest for: ${missing.join(", ")}.\n` +
        "Run `electron-vite build` first; it records the packages each bundle inlines."
    );
  }
  // Canary: the renderer always inlines react. Without it the collector broke
  // and the notice would silently lose the whole renderer.
  if (!bundled.packages.some((p) => p.name === "react")) {
    die(
      `No ${MANIFEST_DIR}/ manifest lists react; the bundled-package collector is not recording the renderer.`
    );
  }
  // electron-builder doesn't package these (electron-builder.config.cjs), so
  // they aren't in the notice either. Before the bundles merge in: a package
  // the renderer inlines ships whatever node_modules does.
  const cliOnly = new Set(cliOnlyDeps.cliOnlyPackages(repoRoot));
  for (const key of Object.keys(cache)) {
    if (cliOnly.has(cache[key].name)) delete cache[key];
  }
  for (const pkg of bundled.packages) {
    if (shouldIgnore(pkg.name, walkOpts.ignoredDeps, walkOpts.ignoredPrefixes))
      continue;
    cache[`${pkg.name}@${pkg.version}`] ??= {
      name: pkg.name,
      version: pkg.version,
      license: null,
      path: path.resolve(repoRoot, pkg.path),
    };
  }
  // The final shipped set, for tools that audit what ships.
  fs.writeFileSync(
    path.join(repoRoot, MANIFEST_DIR, SHIPPED_FILE),
    JSON.stringify(
      Object.keys(cache)
        .sort(byCodepoint)
        .map((k) => ({
          name: cache[k].name,
          version: cache[k].version,
          path: path
            .relative(repoRoot, cache[k].path ?? "")
            .split(path.sep)
            .join("/"),
        })),
      null,
      2
    ) + "\n"
  );

  const groups = new Map(); // spdx -> {texts: Map<text, Set<pkg>>, nofile: [[name,version]]}
  const nofile = [];
  const notices = []; // [name, version, file, text]
  const rejected = [];
  const unresolved = []; // no resolvable license — fails closed
  for (const key of Object.keys(cache).sort(byCodepoint)) {
    const dep = cache[key];
    const { name, version, path: installPath } = dep;
    const raw = dep.license || declaredLicense(installPath);
    const spdx = electSpdx(raw);
    if (isExpressionRejected(raw)) rejected.push([name, version, spdx]);
    else if (spdx === "UNKNOWN") unresolved.push([name, version]);
    const text = diskLicenseText(installPath);
    const notice = diskFile(installPath, NOTICE_FILE_CANDIDATES);
    if (notice) notices.push([name, version, notice.file, notice.text]);
    const bucket = licenseGroup(groups, spdx);
    if (text) {
      addLicenseText(bucket, text, `${name} ${version}`);
    } else {
      bucket.nofile.push([name, version]);
      nofile.push([spdx, name, version]);
    }
  }

  const fontLicenses = bundledFontLicenses({
    fonts: config.fonts ?? [],
    bundledPackages: bundled.packages,
    isIgnored: (name) =>
      shouldIgnore(name, walkOpts.ignoredDeps, walkOpts.ignoredPrefixes),
    repoRoot,
  });
  for (const { component, spdx, text } of fontLicenses.licensed) {
    addLicenseText(licenseGroup(groups, spdx), text, component);
  }

  const product = projectName(config);
  const out = [
    `${product} — Third-Party Software Licenses`,
    "",
    "This product includes the third-party open-source software listed below,",
    "grouped by license. The Electron runtime additionally bundles Chromium, V8,",
    "Node.js and other components whose licenses are provided in the accompanying",
    "LICENSES.chromium.html file.",
    "",
  ];
  const SEP = "=".repeat(80);
  const SUB = "-".repeat(80);

  const spdxOrder = [...groups.keys()].sort((a, b) => {
    const d = groupSize(groups.get(b)) - groupSize(groups.get(a));
    return d || byCodepoint(a, b);
  });
  for (const spdx of spdxOrder) {
    const bucket = groups.get(spdx);
    out.push(SEP, spdx, SEP, "");
    const textKeys = [...bucket.texts.keys()].sort((ta, tb) => {
      const ka = [...bucket.texts.get(ta)].sort(byCodepoint)[0].toLowerCase();
      const kb = [...bucket.texts.get(tb)].sort(byCodepoint)[0].toLowerCase();
      return byCodepoint(ka, kb);
    });
    for (const tkey of textKeys) {
      const pkgs = [...bucket.texts.get(tkey)].sort(byLower);
      out.push("Components covered by this license text:");
      for (const p of pkgs) out.push(`  - ${p}`);
      out.push("", rstripNewlines(tkey), "", SUB, "");
    }
    // Only what the package itself states: its declared license, no invented
    // copyright line.
    if (bucket.nofile.length) {
      out.push(
        `Components licensed under ${spdx} (declared in package.json) whose package includes no license file:`
      );
      const sorted = [...bucket.nofile].sort((a, b) => byLower(a[0], b[0]));
      for (const [name, version_] of sorted)
        out.push(`  - ${name} ${version_}`);
      out.push("", SUB, "");
    }
  }

  if (notices.length) {
    out.push(SEP, "Notices included with components", SEP, "");
    for (const [name, version, file, noticeText] of notices) {
      out.push(
        `${name} ${version} (${file}):`,
        "",
        rstripNewlines(noticeText),
        "",
        SUB,
        ""
      );
    }
  }

  const text = out.join("\n").replace(/\n+$/, "") + "\n";
  return {
    text,
    cacheSize: Object.keys(cache).length,
    groupCount: groups.size,
    nofile,
    rejected,
    unresolved,
    unlicensedFonts: fontLicenses.unlicensed,
  };
}

function reportRejected(rejected) {
  console.error(
    `\nRefusing to generate ${DEFAULT_OUTPUT}: ${rejected.length} package(s) ` +
      "ship a copyleft license Epic rejects (GPL/LGPL/AGPL/EPL/CPL/EUPL/MS-PL). " +
      "Remove, replace, or clear with Legal/counsel:"
  );
  for (const [name, version, spdx] of [...rejected].sort((a, b) =>
    byCodepoint(a[0], b[0])
  )) {
    console.error(`  - ${name} ${version}  [${spdx}]`);
  }
}

function reportUnresolved(unresolved) {
  console.error(
    `\nRefusing to generate ${DEFAULT_OUTPUT}: ${unresolved.length} package(s) ` +
      "have no resolvable license. Every shipped dependency must carry a known " +
      "license — add a SPDX id / LICENSE file upstream, or clear with Legal:"
  );
  for (const [name, version] of [...unresolved].sort((a, b) =>
    byCodepoint(a[0], b[0])
  )) {
    console.error(`  - ${name} ${version}`);
  }
}

function reportUnlicensedFonts(unlicensedFonts) {
  console.error(
    `\nRefusing to generate ${DEFAULT_OUTPUT}: ${unlicensedFonts.length} package(s) ` +
      "put font files in the app without a license in the notice. Add each " +
      `font under "fonts" in ${LICENSES_CONFIG_FILENAME}:`
  );
  for (const [name, version] of unlicensedFonts) {
    console.error(`  - ${name} ${version}`);
  }
}

function main() {
  const argv = process.argv.slice(2);
  const outIdx = argv.indexOf("--output");
  const outputArg = outIdx !== -1 ? argv[outIdx + 1] : null;

  // Only the repo config, so the build works from a plain checkout.
  const repoRoot = path.resolve(import.meta.dirname, "..");
  const configPath = path.join(repoRoot, LICENSES_CONFIG_FILENAME);
  const config = readJSON(configPath);
  if (config === null) die(`Could not parse ${configPath}`);
  const pnpmCfg = config.pnpm;

  const {
    text,
    cacheSize,
    groupCount,
    nofile,
    rejected,
    unresolved,
    unlicensedFonts,
  } = buildBundle(config, repoRoot, pnpmCfg);

  if (rejected.length || unresolved.length || unlicensedFonts.length) {
    if (rejected.length) reportRejected(rejected);
    if (unresolved.length) reportUnresolved(unresolved);
    if (unlicensedFonts.length) reportUnlicensedFonts(unlicensedFonts);
    process.exit(1);
  }

  const outPath = outputArg
    ? path.resolve(outputArg)
    : path.resolve(repoRoot, pnpmCfg.bundleOutputPath || DEFAULT_OUTPUT);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, text);
  console.error(
    `\nBundled ${cacheSize} shipped packages across ${groupCount} license group(s)`
  );
  console.error(`  -> ${outPath}`);
  if (nofile.length) {
    console.error(
      `\n${nofile.length} package(s) ship no license file (listed by declared license only):`
    );
    for (const [spdx, name, version] of nofile) {
      console.error(`  - ${name} ${version}  [${spdx}]`);
    }
  }
}

main();
