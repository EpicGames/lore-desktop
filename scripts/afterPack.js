// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

const fs = require("fs");
const path = require("path");

const { verifyBundledDocs } = require("./verifyBundledDocs.cjs");
const { verifyLicenseNotice } = require("./verifyLicenseNotice.cjs");

// electron-builder only warns when an extraResources source is missing, so a
// build that skipped licenses:generate would package an app with no notice.
// Fail the pack instead.
module.exports = async function afterPack(context) {
  const resourcesDir = ["darwin", "mas"].includes(context.electronPlatformName)
    ? path.join(
        context.appOutDir,
        `${context.packager.appInfo.productFilename}.app`,
        "Contents",
        "Resources"
      )
    : path.join(context.appOutDir, "resources");
  const notice = path.join(resourcesDir, "THIRD_PARTY_LICENSES.txt");
  let size = 0;
  try {
    size = fs.statSync(notice).size;
  } catch {
    // missing; reported below
  }
  if (size === 0) {
    throw new Error(
      `${notice} is missing or empty. Run \`npm run licenses:generate\` after electron-vite build.`
    );
  }
  verifyLicenseNotice(resourcesDir, context.packager.info.projectDir);
  verifyBundledDocs(resourcesDir, process.env.BUILD_TYPE);
};
