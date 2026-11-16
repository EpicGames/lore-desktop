// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  DATE_AXIS_LABEL_FONT,
  DATE_AXIS_LABEL_INSET_PX,
  DATE_AXIS_LABEL_PADDING_PX,
  DATE_AXIS_STICKY_LINE_X_PX,
} from "./constants";
import { measureLabelWidth } from "./measureLabelWidth";

import type { IDateBucket } from "./walkDays";

export interface IDateAxisPanel {
  key: string;
  left: number;
  right: number;
  label: string;
  labelWidth: number;
  labelX: number;
  isThinned: boolean;
  stickyEdgeX: number | null;
  hasRightDivider: boolean;
}

// Zooming out narrows panels below the labels they were sized for, until the
// walk re-runs. A thinned panel loses its label and the left divider it would
// straddle. Leftmost-first, so the sticky label is always the one kept.
const thinCollidingLabels = (panels: IDateAxisPanel[]) => {
  let lastLabelRight = -Infinity;
  for (let i = panels.length - 1; i >= 0; i -= 1) {
    const panel = panels[i];
    panel.isThinned = panel.labelX < lastLabelRight + DATE_AXIS_LABEL_INSET_PX;
    if (!panel.isThinned) {
      lastLabelRight = panel.labelX + panel.labelWidth;
    }
  }
};

export const buildDateAxisPanels = (
  buckets: IDateBucket[],
  scale: number,
  offsetX: number,
  viewportWidth: number
): IDateAxisPanel[] => {
  const panels: IDateAxisPanel[] = [];

  for (const bucket of buckets) {
    const naturalLeft = bucket.xStartWorld * scale + offsetX;
    const naturalRight = bucket.xEndWorld * scale + offsetX;
    const labelWidth = measureLabelWidth(bucket.label, DATE_AXIS_LABEL_FONT);
    const minWidth = labelWidth + DATE_AXIS_LABEL_PADDING_PX;

    // Only the terminals can be narrower than their own label
    const left = bucket.isOldest
      ? Math.min(naturalLeft, naturalRight - minWidth)
      : naturalLeft;
    const right = bucket.isNewest
      ? Math.max(naturalRight, naturalLeft + minWidth)
      : naturalRight;

    if (right <= 0 || left >= viewportWidth) {
      continue;
    }

    const naturalLabelX = left + DATE_AXIS_LABEL_INSET_PX;
    // Pin to the strip edge, pushing off once the panel is too far gone to
    // hold the label without overlapping its newer neighbour.
    const pinnedX = Math.min(
      DATE_AXIS_LABEL_INSET_PX,
      right - labelWidth - DATE_AXIS_LABEL_INSET_PX
    );
    const labelX = Math.max(naturalLabelX, pinnedX);
    // Only marks a stand-in label that is actually on screen: a departing panel
    // pushes its label off, and a marker without a label reads as strip chrome.
    const stickyEdgeX =
      labelX > naturalLabelX && right >= minWidth
        ? DATE_AXIS_STICKY_LINE_X_PX
        : null;

    panels.push({
      key: String(bucket.startDay.getTime()),
      left,
      right,
      label: bucket.label,
      labelWidth,
      labelX,
      isThinned: false,
      stickyEdgeX,
      hasRightDivider: bucket.isNewest,
    });
  }

  thinCollidingLabels(panels);

  return panels;
};
