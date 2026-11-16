// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { BranchIcon, QuestionCircleIcon } from "@epicgames/eds-react";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resolveIcon } from "../iconRegistry";

import type { ReactNode } from "react";

// EDS renders every icon as `<svg data-eds-icon>` around the glyph's
// `<path d>`; the path data is the only thing that tells two icons apart.
function glyphOf(root: HTMLElement): string {
  return Array.from(root.querySelectorAll("svg[data-eds-icon] path"))
    .map((path) => path.getAttribute("d"))
    .join("|");
}

function renderGlyphReference(node: ReactNode): string {
  const { container } = render(<div>{node}</div>);
  return glyphOf(container);
}

async function renderResolved(node: ReactNode): Promise<HTMLElement> {
  const { container } = render(<div>{node}</div>);
  // The icon module is loaded by React.lazy; let the Suspense boundary settle.
  await waitFor(() => {
    expect(container.querySelector("svg")).not.toBeNull();
  });
  return container;
}

function silenceWarnings() {
  return vi.spyOn(console, "warn").mockImplementation(() => {});
}

function warningsMentioning(
  spy: ReturnType<typeof silenceWarnings>,
  needle: string
): string[] {
  return spy.mock.calls
    .map((call) => call.map(String).join(" "))
    .filter((message) => message.includes(needle));
}

let warnSpy: ReturnType<typeof silenceWarnings>;
let fallbackGlyph = "";
let branchGlyph = "";

beforeEach(() => {
  warnSpy = silenceWarnings();
  fallbackGlyph = renderGlyphReference(<QuestionCircleIcon />);
  branchGlyph = renderGlyphReference(<BranchIcon />);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("resolveIcon — visible fallback for a name that isn't an EDS icon", () => {
  it("renders the question-mark glyph, not an empty slot", async () => {
    expect(fallbackGlyph).not.toBe("");

    const container = await renderResolved(
      resolveIcon("WarningIcon", "@test/unknown-name")
    );

    expect(glyphOf(container)).toBe(fallbackGlyph);
  });

  it("renders the declared icon when the name does resolve", async () => {
    const container = await renderResolved(
      resolveIcon("BranchIcon", "@test/known-name")
    );

    expect(glyphOf(container)).toBe(branchGlyph);
    expect(glyphOf(container)).not.toBe(fallbackGlyph);
  });

  it("renders nothing when no icon is declared", async () => {
    expect(resolveIcon(undefined, "@test/no-icon")).toBeUndefined();

    const { container } = render(
      <div>{resolveIcon(undefined, "@test/no-icon")}</div>
    );
    await act(async () => {});

    expect(container.querySelector("svg")).toBeNull();
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("falls back when the matched module resolves to no component", async () => {
    // `icons/index.js` is in the glob (it sits beside the icon modules) but
    // is a re-export barrel: no `index` export, no default. That is the
    // non-component path, reachable without a test seam.
    const container = await renderResolved(
      resolveIcon("index", "@test/barrel")
    );

    expect(glyphOf(container)).toBe(fallbackGlyph);
    expect(warningsMentioning(warnSpy, '"index"')).toHaveLength(1);
  }, 30_000);
});

describe("resolveIcon — dev warning", () => {
  it("warns once per (pluginId, name) across repeated renders", async () => {
    const { rerender, container } = render(
      <div>{resolveIcon("NoSuchIcon", "@test/warn-once")}</div>
    );
    rerender(<div>{resolveIcon("NoSuchIcon", "@test/warn-once")}</div>);
    rerender(<div>{resolveIcon("NoSuchIcon", "@test/warn-once")}</div>);
    await waitFor(() => {
      expect(container.querySelector("svg")).not.toBeNull();
    });

    const warnings = warningsMentioning(warnSpy, "NoSuchIcon");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("@test/warn-once");
  });

  it("warns once per pair on the no-component path too", async () => {
    await renderResolved(resolveIcon("index", "@test/barrel-repeat"));
    await renderResolved(resolveIcon("index", "@test/barrel-repeat"));

    expect(warningsMentioning(warnSpy, "@test/barrel-repeat")).toHaveLength(1);
  }, 30_000);

  it("warns separately for a second plugin declaring the same bad name", async () => {
    await renderResolved(resolveIcon("SharedBadIcon", "@test/first"));
    await renderResolved(resolveIcon("SharedBadIcon", "@test/second"));

    expect(warningsMentioning(warnSpy, "@test/first")).toHaveLength(1);
    expect(warningsMentioning(warnSpy, "@test/second")).toHaveLength(1);
  });
});

describe("resolveIcon — packaged build (import.meta.env.DEV = false)", () => {
  // Vitest sets import.meta.env.DEV = true by default. Flip it off for this
  // block so we exercise the packaged-build code path.
  let originalDev: boolean;
  beforeEach(() => {
    originalDev = import.meta.env.DEV;
    (import.meta.env as unknown as { DEV: boolean }).DEV = false;
  });
  afterEach(() => {
    (import.meta.env as unknown as { DEV: boolean }).DEV = originalDev;
  });

  it("still renders the fallback glyph but stays silent", async () => {
    const container = await renderResolved(
      resolveIcon("TypoIcon", "@test/packaged")
    );

    expect(glyphOf(container)).toBe(fallbackGlyph);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("stays silent on the no-component path", async () => {
    const container = await renderResolved(
      resolveIcon("index", "@test/barrel-packaged")
    );

    expect(glyphOf(container)).toBe(fallbackGlyph);
    expect(warnSpy).not.toHaveBeenCalled();
  }, 30_000);
});
