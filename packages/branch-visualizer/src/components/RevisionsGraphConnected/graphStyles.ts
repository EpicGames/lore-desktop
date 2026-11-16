// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { css, keyframes } from "@emotion/css";

import {
  ARCHIVE_ICON_HOVER_COLOR,
  BASE_SCALE,
  PILL_DIVIDER_COLOR,
  PILL_DIVIDER_HOVER_COLOR,
} from "../../utils/graph/constants";

export interface IStyleRule {
  selector: string;
  declarations: Record<string, string>;
}

export const EDGE_VARS = [
  "--edge-color",
  "--edge-width",
  "--edge-dash",
] as const;
export const LABEL_VARS = ["--label-fill", "--label-text"] as const;

const HIT_STROKE_WIDTH_PX = 10;
const NODE_HOVER_STROKE = "#fff";

const LABEL_HOVER_BRIGHTNESS = "brightness(1.135)";
const BRANCH_PULSE_BRIGHTNESS = "brightness(1.4)";

const branchPulseKeyframes = keyframes`
  0%, 100% {
    filter: brightness(1);
  }
  50% {
    filter: ${BRANCH_PULSE_BRIGHTNESS};
  }
`;

export const NODE_INTERACTIVE_CLASS = "node-interactive";

export const GRAPH_STYLE_RULES: IStyleRule[] = [
  {
    selector: ".edge",
    declarations: {
      stroke: "var(--edge-color)",
      "stroke-width": "var(--edge-width)",
      "stroke-dasharray": "var(--edge-dash, none)",
      fill: "none",
    },
  },
  {
    selector: ".edge-hit",
    declarations: {
      stroke: "transparent",
      "stroke-width": String(HIT_STROKE_WIDTH_PX / BASE_SCALE),
      fill: "none",
    },
  },
  { selector: ".label rect", declarations: { fill: "var(--label-fill)" } },
  { selector: ".label text", declarations: { fill: "var(--label-text)" } },
  {
    selector: ".label .label-check",
    declarations: { stroke: "var(--label-text)" },
  },
  {
    selector: ".archive-icon:hover .archive-box",
    declarations: { stroke: ARCHIVE_ICON_HOVER_COLOR },
  },
  {
    selector: ".archive-icon:hover .archive-glyph path",
    declarations: { fill: ARCHIVE_ICON_HOVER_COLOR },
  },
  {
    selector: `.${NODE_INTERACTIVE_CLASS}:hover .node-shape`,
    declarations: { stroke: NODE_HOVER_STROKE },
  },
  {
    selector: `.${NODE_INTERACTIVE_CLASS}:hover .pill-divider`,
    declarations: { stroke: PILL_DIVIDER_HOVER_COLOR },
  },
  { selector: ".pill-divider", declarations: { stroke: PILL_DIVIDER_COLOR } },
  {
    selector: "[data-selected-node] .pill-divider",
    declarations: { stroke: PILL_DIVIDER_HOVER_COLOR },
  },
  {
    selector: ".label[data-interactive]",
    declarations: { cursor: "pointer" },
  },
  {
    selector: ".label[data-interactive]:hover",
    declarations: { filter: LABEL_HOVER_BRIGHTNESS },
  },
  {
    selector: "[data-pulse]",
    declarations: {
      animation: `${branchPulseKeyframes} 1.1s ease-in-out 1`,
    },
  },
];

const declarationBlock = (declarations: Record<string, string>): string =>
  Object.entries(declarations)
    .map(([property, value]) => `${property}: ${value};`)
    .join(" ");

export const renderStyleRules = (
  rules: IStyleRule[],
  rootClass: string
): string =>
  rules
    .map(
      (rule) =>
        `.${rootClass} ${rule.selector} { ${declarationBlock(rule.declarations)} }`
    )
    .join("\n");

const nestedRules = (rules: IStyleRule[]): string =>
  rules
    .map(
      (rule) => `& ${rule.selector} { ${declarationBlock(rule.declarations)} }`
    )
    .join("\n");

export const graphRootClass: string = css`
  ${nestedRules(GRAPH_STYLE_RULES)}
`;
