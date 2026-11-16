// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isBackgroundClick } from "./isBackgroundClick";

const SVG_NS = "http://www.w3.org/2000/svg";

const svgChild = (parent: Element, tag: string, className = ""): Element => {
  const element = document.createElementNS(SVG_NS, tag);
  if (className) element.setAttribute("class", className);
  parent.appendChild(element);
  return element;
};

describe("isBackgroundClick", () => {
  const svg = document.createElementNS(SVG_NS, "svg");
  const grid = svgChild(svg, "g");
  grid.setAttribute("data-graph-background", "");
  const gridRect = svgChild(grid, "rect");
  const pos = svgChild(svg, "g", "pos");
  const posCircle = svgChild(pos, "circle", "node-shape");
  const label = svgChild(svg, "g", "label pos");
  const labelText = svgChild(label, "text");
  const edge = svgChild(svg, "path", "edge");
  const archiveIcon = svgChild(svg, "g");
  archiveIcon.setAttribute("data-archive-icon", "");
  const archiveGlyph = svgChild(archiveIcon, "path");
  const dateAxis = svgChild(svg, "g");
  const dateAxisText = svgChild(dateAxis, "text");

  it("is true for the svg itself and anything inside the grid", () => {
    expect(isBackgroundClick(svg, svg)).toBe(true);
    expect(isBackgroundClick(grid, svg)).toBe(true);
    expect(isBackgroundClick(gridRect, svg)).toBe(true);
  });

  it("is false inside a node, label, edge or archive icon", () => {
    for (const target of [
      pos,
      posCircle,
      label,
      labelText,
      edge,
      archiveIcon,
      archiveGlyph,
    ]) {
      expect(isBackgroundClick(target, svg)).toBe(false);
    }
  });

  it("is false for other svg chrome such as the date axis", () => {
    expect(isBackgroundClick(dateAxis, svg)).toBe(false);
    expect(isBackgroundClick(dateAxisText, svg)).toBe(false);
  });
});
