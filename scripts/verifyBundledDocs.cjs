// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Checks the legal documents packaged with the app. electron-builder only
// warns when an extraResources source is missing, and NOTICE.md tells the user
// the MIT text is in the LICENSE file of their installation.

const fs = require("fs");
const path = require("path");

const NOTICE_FILE_NAME = "NOTICE.md";
const REQUIRED_DOCS = [NOTICE_FILE_NAME, "LICENSE"];
// The effective date names a release, so it is only known when that release
// is cut.
const UNFILLED_EFFECTIVE_DATE = /Effective date: \[/;

function verifyBundledDocs(resourcesDir, buildType) {
  for (const name of REQUIRED_DOCS) {
    const file = path.join(resourcesDir, name);
    let size = 0;
    try {
      size = fs.statSync(file).size;
    } catch {
      // missing; reported below
    }
    if (size === 0) throw new Error(`${file} is missing or empty.`);
  }
  const notice = fs.readFileSync(
    path.join(resourcesDir, NOTICE_FILE_NAME),
    "utf8"
  );
  if (buildType === "release" && UNFILLED_EFFECTIVE_DATE.test(notice)) {
    throw new Error(
      `${NOTICE_FILE_NAME} still has the effective date placeholder. Set it to this release's date before packaging a release.`
    );
  }
}

module.exports = { verifyBundledDocs };
