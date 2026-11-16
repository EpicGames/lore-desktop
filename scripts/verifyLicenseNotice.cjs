// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Checks a packaged app against the THIRD_PARTY_LICENSES.txt packaged with it:
// every third-party package in app.asar must be credited at its version. The
// notice is derived from `pnpm list` and the bundle manifests, not from what
// electron-builder copied, so the two can drift silently.

const fs = require("fs");
const path = require("path");

const asar = require("@electron/asar");

const PACKAGE_JSON = /(?:^|\/)node_modules\/(?:@[^/]+\/)?[^/]+\/package\.json$/;

// name@version of every package in the archive, nested copies included.
// asar lists and resolves entries with the platform separator (`\` on
// Windows), so look them up as listed and only normalize a copy to match.
function packagesInAsar(archive, asarModule = asar) {
  const packages = new Set();
  for (const entry of asarModule.listPackage(archive, { isPack: false })) {
    const file = entry.replace(/^[\\/]/, "");
    if (!PACKAGE_JSON.test(file.replace(/\\/g, "/"))) continue;
    const stat = asarModule.statFile(archive, file, false);
    const json = stat.unpacked
      ? fs.readFileSync(path.join(`${archive}.unpacked`, file), "utf8")
      : asarModule.extractFile(archive, file).toString("utf8");
    const { name, version } = JSON.parse(json);
    if (name && version) packages.add(`${name}@${version}`);
  }
  return packages;
}

// The notice credits each package on a `  - <name> <version>` line.
function creditedPackages(notice) {
  return new Set(
    [...notice.matchAll(/^ {2}- (\S+) (\S+)$/gm)].map((m) => `${m[1]}@${m[2]}`)
  );
}

// First-party packages are left out of the notice by licenses.config.json, so
// they are left out of the check the same way.
function uncreditedPackages(
  packages,
  notice,
  { ignoredDependencies, ignoredPrefixes }
) {
  const credited = creditedPackages(notice);
  return [...packages]
    .filter((id) => {
      const name = id.slice(0, id.lastIndexOf("@"));
      return (
        !credited.has(id) &&
        !ignoredDependencies.includes(name) &&
        !ignoredPrefixes.some((prefix) => name.startsWith(prefix))
      );
    })
    .sort();
}

function verifyLicenseNotice(resourcesDir, projectDir) {
  const { pnpm } = JSON.parse(
    // The config bundle_licenses.mjs reads, so the check matches the notice it built.
    fs.readFileSync(path.join(projectDir, "licenses.config.json"), "utf8")
  );
  const missing = uncreditedPackages(
    packagesInAsar(path.join(resourcesDir, "app.asar")),
    fs.readFileSync(
      path.join(resourcesDir, "THIRD_PARTY_LICENSES.txt"),
      "utf8"
    ),
    {
      ignoredDependencies: pnpm.ignoredDependencies ?? [],
      ignoredPrefixes: pnpm.ignoredPrefixes ?? [],
    }
  );
  if (missing.length) {
    throw new Error(
      `THIRD_PARTY_LICENSES.txt does not credit packages the app ships:\n  ${missing.join("\n  ")}\n` +
        "Fix the dependency walk in scripts/bundle_licenses.mjs, or exclude the package from packaging in electron-builder.config.cjs."
    );
  }
}

module.exports = { packagesInAsar, uncreditedPackages, verifyLicenseNotice };
