// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const GRAPH_BACKGROUND_ATTRIBUTE = "data-graph-background";

const INTERACTIVE_ANCESTORS =
  ".pos, .label, .edge, .archive-icon, [data-archive-icon]";

export const isBackgroundClick = (target: Element, svg: Element): boolean => {
  if (target.closest(INTERACTIVE_ANCESTORS)) return false;
  return (
    target === svg || target.closest(`[${GRAPH_BACKGROUND_ATTRIBUTE}]`) !== null
  );
};
