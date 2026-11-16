// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { MARKDOWN_ROOT_ATTR, MarkdownLink } from "../MarkdownLink";

beforeAll(() => {
  if (typeof globalThis.CSS?.escape !== "function") {
    (globalThis as { CSS?: { escape: (s: string) => string } }).CSS = {
      escape: (s: string) => s,
    };
  }
});

describe("MarkdownLink", () => {
  it("scrolls to the heading inside its markdown root instead of navigating", () => {
    window.location.hash = "#/files";
    render(
      <div {...{ [MARKDOWN_ROOT_ATTR]: "" }}>
        <h2 id="setup">Setup</h2>
        <MarkdownLink href="#setup">jump</MarkdownLink>
      </div>
    );
    const heading = screen.getByRole("heading", { name: "Setup" });
    heading.scrollIntoView = vi.fn();

    const navigated = fireEvent.click(
      screen.getByRole("link", { name: "jump" })
    );

    expect(navigated).toBe(false);
    expect(heading.scrollIntoView).toHaveBeenCalled();
    expect(window.location.hash).toBe("#/files");
  });

  it.each(["mailto:a@example.com", "docs/readme.md", "file:///etc/passwd"])(
    "prevents navigation to %s",
    (href) => {
      render(<MarkdownLink href={href}>link</MarkdownLink>);

      expect(fireEvent.click(screen.getByRole("link", { name: "link" }))).toBe(
        false
      );
    }
  );

  it("lets an http(s) link through to main's external-link handler", () => {
    render(<MarkdownLink href="https://example.com">site</MarkdownLink>);

    expect(fireEvent.click(screen.getByRole("link", { name: "site" }))).toBe(
      true
    );
  });
});
