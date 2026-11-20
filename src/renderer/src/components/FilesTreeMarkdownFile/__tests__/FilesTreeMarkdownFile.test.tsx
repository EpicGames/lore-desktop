// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { lowlight } from "@renderer/utils/highlight/lowlight";
import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  FilesTreeMarkdownFile,
  MAX_AUTO_HIGHLIGHT_CHARS,
  MAX_MARKDOWN_PREVIEW_CHARS,
} from "../FilesTreeMarkdownFile";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("FilesTreeMarkdownFile", () => {
  it("renders ordinary Markdown", () => {
    render(<FilesTreeMarkdownFile content={"# Title\n\nBody"} />);

    expect(screen.getByRole("heading", { name: "Title" })).toBeTruthy();
  });

  it("does not parse a document over the preview limit", () => {
    const huge = `# Title\n\n${"x".repeat(MAX_MARKDOWN_PREVIEW_CHARS)}`;

    render(<FilesTreeMarkdownFile content={huge} />);

    expect(screen.getByRole("status").textContent).toBe(
      "filesTree.files.markdownTooLarge"
    );
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("does not auto-detect the language of a large unlabelled block", () => {
    const highlightAuto = vi.spyOn(lowlight, "highlightAuto");
    const block = "a = 1\n".repeat(MAX_AUTO_HIGHLIGHT_CHARS / 6 + 1);

    const { container } = render(
      <FilesTreeMarkdownFile content={"```\n" + block + "```\n"} />
    );

    expect(highlightAuto).not.toHaveBeenCalled();
    expect(container.querySelector("pre code")?.textContent).toContain("a = 1");
  });

  it("does not auto-detect many small unlabelled blocks that add up past the limit", () => {
    const highlightAuto = vi.spyOn(lowlight, "highlightAuto");
    const blockCount = 25;
    const block = "```\n" + "a = 1\n".repeat(200) + "```\n\n";
    expect(block.length).toBeLessThan(MAX_AUTO_HIGHLIGHT_CHARS);
    expect(block.length * blockCount).toBeGreaterThan(MAX_AUTO_HIGHLIGHT_CHARS);

    const { container } = render(
      <FilesTreeMarkdownFile content={block.repeat(blockCount)} />
    );

    expect(highlightAuto).not.toHaveBeenCalled();
    expect(container.querySelectorAll("pre code")).toHaveLength(blockCount);
  });

  it("still highlights labelled blocks in a document past the limit", () => {
    const highlight = vi.spyOn(lowlight, "highlight");
    const filler = "x".repeat(MAX_AUTO_HIGHLIGHT_CHARS);

    render(
      <FilesTreeMarkdownFile
        content={`${filler}\n\n\`\`\`javascript\nconst a = 1;\n\`\`\`\n`}
      />
    );

    expect(highlight).toHaveBeenCalledWith("javascript", "const a = 1;");
  });

  it("still auto-detects a small unlabelled block", () => {
    const highlightAuto = vi.spyOn(lowlight, "highlightAuto");

    render(<FilesTreeMarkdownFile content={"```\nconst a = 1;\n```\n"} />);

    expect(highlightAuto).toHaveBeenCalledTimes(1);
  });
});

const renderHtml = (markdown: string) =>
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
    const html = renderHtml(`![diagram](<${src}>)`);

    expect(html).not.toContain("<img");
    expect(html).toContain("diagram");
  });

  it("keeps an absolute https image", () => {
    const html = renderHtml("![logo](https://example.com/logo.png)");

    expect(html).toContain('src="https://example.com/logo.png"');
    expect(html).toContain('referrerPolicy="no-referrer"');
  });
});
