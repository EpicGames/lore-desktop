// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import { describe, expect, it } from "vitest";

import { isSafeMarkdownHref, safeMarkdownComponents } from "./safeMarkdownLink";

describe("isSafeMarkdownHref", () => {
  it.each(["https://example.com", "http://example.com/a?b=1"])(
    "accepts %s",
    (href) => {
      expect(isSafeMarkdownHref(href)).toBe(true);
    }
  );

  it.each([
    "//attacker/share/evil.html",
    "/C:/Users/Public/lore-evil.html",
    "file:///C:/x.html",
    "javascript:alert(1)",
    "data:text/html,x",
    "",
    "foo.html",
    "mailto:a@b.com",
  ])("rejects %j", (href) => {
    expect(isSafeMarkdownHref(href)).toBe(false);
  });

  it("rejects undefined", () => {
    expect(isSafeMarkdownHref(undefined)).toBe(false);
  });
});

describe("safeMarkdownComponents", () => {
  const render = (md: string) =>
    renderToStaticMarkup(
      <ReactMarkdown components={safeMarkdownComponents}>{md}</ReactMarkdown>
    );

  it("renders an https link as an anchor with rel", () => {
    const html = render("[x](https://example.com)");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it.each([
    "[x](//attacker/share/evil.html)",
    "[x](/C:/Users/Public/evil.html)",
    "[x](file:///C:/x.html)",
    "[x](foo.html)",
  ])("renders %s as plain text", (md) => {
    const html = render(md);
    expect(html).not.toContain("<a");
    expect(html).toContain("x");
  });

  it("renders an https image", () => {
    const html = render("![x](https://example.com/p.png)");
    expect(html).toContain("<img");
    expect(html).toContain('src="https://example.com/p.png"');
  });

  it.each([
    "![x](//attacker/share/p.png)",
    "![x](/C:/Users/Public/p.png)",
    "![x](file:///C:/p.png)",
    "![x](p.png)",
    "![x](data:image/png;base64,AAAA)",
  ])("renders %s as alt text only", (md) => {
    const html = render(md);
    expect(html).not.toContain("<img");
    expect(html).toContain("x");
  });
});
