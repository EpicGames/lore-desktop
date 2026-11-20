// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FilesTreeMarkdownFile } from "../FilesTreeMarkdownFile";

const render = (markdown: string) =>
  renderToStaticMarkup(<FilesTreeMarkdownFile content={markdown} />);

describe("FilesTreeMarkdownFile images", () => {
  it.each([
    "//attacker/share/a.png",
    "\\\\attacker\\share\\a.png",
    "file://attacker/share/a.png",
    "file:///C:/Users/Public/a.png",
    "./docs/a.png",
    "/docs/a.png",
    "javascript:alert(1)",
  ])("renders %j as its alt text, with no <img>", (src) => {
    const html = render(`![diagram](<${src}>)`);

    expect(html).not.toContain("<img");
    expect(html).toContain("diagram");
  });

  it("keeps an absolute https image", () => {
    const html = render("![logo](https://example.com/logo.png)");

    expect(html).toContain('src="https://example.com/logo.png"');
    expect(html).toContain('referrerPolicy="no-referrer"');
  });
});
