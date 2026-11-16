// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { filePathToLanguage } from "@renderer/utils/highlight/filePathToLanguage";

const MARKDOWN_EXTENSIONS = [
  "md",
  "markdown",
  "mdown",
  "mkdn",
  "mkd",
  "mdtext",
  "mdtxt",
];

// Extensionless filenames conventionally treated as markdown
const MARKDOWN_BASENAMES = ["readme"];

export const isSupportedMarkdown = (path: string) => {
  const basename = path.split("/").pop() ?? "";

  if (MARKDOWN_BASENAMES.includes(basename.toLowerCase())) {
    return true;
  }

  // Reject if no extension or if the only dot is at the start (e.g., .file)
  if (basename.startsWith(".") && !basename.slice(1).includes(".")) {
    return false;
  }

  // Extensionless files (e.g. Makefile, LICENSE) are treated as markdown
  const lastDotIndex = basename.lastIndexOf(".");
  if (lastDotIndex <= 0) {
    return true;
  }

  const ext = basename.slice(lastDotIndex + 1).toLowerCase();
  return MARKDOWN_EXTENSIONS.includes(ext);
};

// Markdown-eligible files with no recognized language (e.g. DCO, LICENSE).
export const hasNoPreciseExtension = (path: string) =>
  isSupportedMarkdown(path) && !filePathToLanguage(path);
