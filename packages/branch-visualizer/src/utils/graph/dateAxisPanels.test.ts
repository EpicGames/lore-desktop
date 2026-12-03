// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import {
  DATE_AXIS_BORDER_PX,
  DATE_AXIS_HEIGHT_PX,
  DATE_AXIS_LABEL_INSET_PX,
  DATE_AXIS_LABEL_PADDING_PX,
  DATE_AXIS_PANEL_BOTTOM_PX,
  DATE_AXIS_PANEL_TOP_PX,
  DATE_AXIS_STICKY_LINE_X_PX,
} from "./constants";
import { buildDateAxisPanels } from "./dateAxisPanels";
import { clearLabelWidthCache } from "./measureLabelWidth";

import type { IDateBucket } from "./walkDays";

// jsdom has no 2D context, so the real measurer returns 0 and everything fits.
const PX_PER_CHAR = 7;

const stubTextMetrics = () => {
  const ctx = {
    font: "",
    measureText: (text: string) => ({ width: text.length * PX_PER_CHAR }),
  } as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
};

const labelWidth = (label: string) => label.length * PX_PER_CHAR;
const minWidth = (label: string) =>
  labelWidth(label) + DATE_AXIS_LABEL_PADDING_PX;

const bucket = (
  dayOfMonth: number,
  xStartWorld: number,
  xEndWorld: number,
  label: string,
  flags: { isOldest?: boolean; isNewest?: boolean } = {}
): IDateBucket => ({
  startDay: new Date(2024, 7, dayOfMonth),
  endDay: new Date(2024, 7, dayOfMonth),
  xStartWorld,
  xEndWorld,
  label,
  isOldest: flags.isOldest ?? false,
  isNewest: flags.isNewest ?? false,
  isUnderWidth: false,
  snapUnit: null,
});

// Newest-first and contiguous: 100 world units each against a 93 px minimum.
const threeDays = (): IDateBucket[] => [
  bucket(5, 200, 300, "Aug 5, 2024", { isNewest: true }),
  bucket(4, 100, 200, "Aug 4, 2024"),
  bucket(3, 0, 100, "Aug 3, 2024", { isOldest: true }),
];

// A wide oldest panel: pins at the edge without reaching the push-off.
const wideOldest = (): IDateBucket[] => [
  bucket(5, 400, 500, "Aug 5, 2024", { isNewest: true }),
  bucket(3, 0, 400, "Aug 3, 2024", { isOldest: true }),
];

// Both terminals far under their label width, so both clamps have to fire.
const narrowTerminals = (): IDateBucket[] => [
  bucket(5, 300, 305, "Aug 5, 2024", { isNewest: true }),
  bucket(4, 100, 300, "Aug 4, 2024"),
  bucket(3, 95, 100, "Aug 3, 2024", { isOldest: true }),
];

const VIEWPORT_WIDTH = 400;

describe("buildDateAxisPanels", () => {
  beforeEach(() => {
    clearLabelWidthCache();
    stubTextMetrics();
  });

  it("returns no panels for no buckets", () => {
    expect(buildDateAxisPanels([], 1, 0, VIEWPORT_WIDTH)).toEqual([]);
  });

  it("places an interior panel at the plain screen transform of its bounds", () => {
    const panels = buildDateAxisPanels(threeDays(), 0.5, 30, VIEWPORT_WIDTH);
    const interior = panels.find((p) => p.label === "Aug 4, 2024");

    expect(interior?.left).toBe(100 * 0.5 + 30);
    expect(interior?.right).toBe(200 * 0.5 + 30);
  });

  it("scales panel width with zoom while the label stays a fixed width", () => {
    const wide = buildDateAxisPanels(threeDays(), 1, 0, VIEWPORT_WIDTH)[1];
    const narrow = buildDateAxisPanels(threeDays(), 0.5, 0, VIEWPORT_WIDTH)[1];

    expect(wide.right - wide.left).toBeCloseTo(
      2 * (narrow.right - narrow.left)
    );
    expect(wide.labelX - wide.left).toBe(narrow.labelX - narrow.left);
  });

  it("expands the oldest panel leftwards when it is narrower than its label", () => {
    // 20 world units at scale 1 is far under the 93 px the label needs.
    const buckets = [
      bucket(5, 20, 300, "Aug 5, 2024", { isNewest: true }),
      bucket(3, 0, 20, "Aug 3, 2024", { isOldest: true }),
    ];
    const oldest = buildDateAxisPanels(buckets, 1, 0, VIEWPORT_WIDTH)[1];

    expect(oldest.right).toBe(20);
    expect(oldest.right - oldest.left).toBe(minWidth("Aug 3, 2024"));
  });

  it("expands the newest panel rightwards when it is narrower than its label", () => {
    const buckets = [
      bucket(5, 280, 300, "Aug 5, 2024", { isNewest: true }),
      bucket(3, 0, 280, "Aug 3, 2024", { isOldest: true }),
    ];
    const newest = buildDateAxisPanels(buckets, 1, 0, VIEWPORT_WIDTH)[0];

    expect(newest.left).toBe(280);
    expect(newest.right - newest.left).toBe(minWidth("Aug 5, 2024"));
  });

  it("leaves a terminal panel alone when it already clears its label", () => {
    const panels = buildDateAxisPanels(threeDays(), 1, 0, VIEWPORT_WIDTH);

    expect(panels[0].left).toBe(200);
    expect(panels[0].right).toBe(300);
    expect(panels[2].left).toBe(0);
    expect(panels[2].right).toBe(100);
  });

  it("applies both clamps without conflict to a lone bucket that is both terminals", () => {
    const lone = [
      bucket(5, 100, 100, "Aug 5, 2024", { isOldest: true, isNewest: true }),
    ];
    const [panel] = buildDateAxisPanels(lone, 1, 0, VIEWPORT_WIDTH);

    // Each clamp is a min/max against its own natural bound, so both fire and
    // the panel ends up a full minWidth either side of the lone revision.
    expect(panel.left).toBe(100 - minWidth("Aug 5, 2024"));
    expect(panel.right).toBe(100 + minWidth("Aug 5, 2024"));
  });

  it("lets a label overflow a viewport narrower than itself", () => {
    const lone = [
      bucket(5, 100, 100, "Aug 5, 2024", { isOldest: true, isNewest: true }),
    ];
    const narrowViewport = 50;
    const [panel] = buildDateAxisPanels(lone, 1, 0, narrowViewport);

    expect(panel.isThinned).toBe(false);
    expect(panel.right - panel.left).toBeGreaterThanOrEqual(
      minWidth("Aug 5, 2024")
    );
    expect(panel.labelX + panel.labelWidth).toBeGreaterThan(narrowViewport);
  });

  it("culls panels that fall entirely outside the viewport", () => {
    const offLeft = buildDateAxisPanels(threeDays(), 1, -260, VIEWPORT_WIDTH);
    expect(offLeft.map((p) => p.label)).toEqual(["Aug 5, 2024"]);

    const offRight = buildDateAxisPanels(threeDays(), 1, 210, VIEWPORT_WIDTH);
    expect(offRight.map((p) => p.label)).toEqual([
      "Aug 4, 2024",
      "Aug 3, 2024",
    ]);
  });

  it("marks a right divider on the newest panel only", () => {
    const panels = buildDateAxisPanels(threeDays(), 1, 0, VIEWPORT_WIDTH);

    expect(panels.filter((p) => p.hasRightDivider).map((p) => p.label)).toEqual(
      ["Aug 5, 2024"]
    );
  });

  it("does not pin a label that is still on screen", () => {
    const panels = buildDateAxisPanels(threeDays(), 1, 0, VIEWPORT_WIDTH);

    expect(panels.every((p) => p.stickyEdgeX === null)).toBe(true);
    expect(panels[2].labelX).toBe(0 + DATE_AXIS_LABEL_INSET_PX);
  });

  it("pins the label to the strip edge once its panel runs off the left", () => {
    const panels = buildDateAxisPanels(wideOldest(), 1, -200, VIEWPORT_WIDTH);
    const leftmost = panels[panels.length - 1];

    expect(leftmost.left).toBeLessThan(0);
    expect(leftmost.labelX).toBe(DATE_AXIS_LABEL_INSET_PX);
    // A stroke inside the strip, not on x=0 where it would snap out of view.
    expect(leftmost.stickyEdgeX).toBe(DATE_AXIS_STICKY_LINE_X_PX);
  });

  it("pushes a departing label off and drops its marker with it", () => {
    // Only 10 px of the oldest panel is still on screen, far under its label.
    const panels = buildDateAxisPanels(wideOldest(), 1, -390, VIEWPORT_WIDTH);
    const leftmost = panels[panels.length - 1];

    expect(leftmost.labelX).toBeLessThan(DATE_AXIS_LABEL_INSET_PX);
    expect(leftmost.stickyEdgeX).toBeNull();
  });

  it("drops the marker at the exact point the label stops fitting", () => {
    const minWidthPx = minWidth("Aug 3, 2024");
    const fits = buildDateAxisPanels(wideOldest(), 1, minWidthPx - 400, 400);
    const justUnder = buildDateAxisPanels(
      wideOldest(),
      1,
      minWidthPx - 401,
      400
    );

    expect(fits[fits.length - 1].right).toBe(minWidthPx);
    expect(fits[fits.length - 1].stickyEdgeX).not.toBeNull();
    expect(justUnder[justUnder.length - 1].stickyEdgeX).toBeNull();
  });

  it.each([
    ["evenly sized", threeDays()],
    ["one wide oldest", wideOldest()],
    ["both terminals clamped", narrowTerminals()],
  ])("holds its invariants across a pan sweep (%s)", (_name, buckets) => {
    for (let offsetX = -600; offsetX <= 600; offsetX += 1) {
      const panels = buildDateAxisPanels(buckets, 1, offsetX, VIEWPORT_WIDTH);

      expect(
        panels.filter((p) => p.stickyEdgeX !== null).length
      ).toBeLessThanOrEqual(1);

      for (const panel of panels) {
        expect(panel.right).toBeGreaterThan(panel.left);
        expect(panel.right - panel.left).toBeGreaterThanOrEqual(
          minWidth(panel.label)
        );
        if (panel.stickyEdgeX !== null) {
          expect(panel.left).toBeLessThan(0);
          // Never off the left edge, where it would not render at all.
          expect(panel.stickyEdgeX).toBeGreaterThanOrEqual(
            DATE_AXIS_STICKY_LINE_X_PX
          );
          // A marker with no label beside it reads as strip chrome.
          expect(panel.labelX).toBe(DATE_AXIS_LABEL_INSET_PX);
          expect(panel.labelX + panel.labelWidth).toBeLessThanOrEqual(
            panel.right
          );
        }
      }

      // Nothing is thinned at a settled scale: every panel clears its label.
      expect(panels.every((panel) => !panel.isThinned)).toBe(true);

      for (let i = 0; i + 1 < panels.length; i += 1) {
        const newer = panels[i];
        const older = panels[i + 1];
        expect(older.right).toBeCloseTo(newer.left);
        expect(older.labelX + labelWidth(older.label)).toBeLessThanOrEqual(
          newer.labelX
        );
      }
    }
  });

  it("shows every label while the panels still clear them", () => {
    const panels = buildDateAxisPanels(threeDays(), 1, 0, VIEWPORT_WIDTH);

    expect(panels.every((p) => !p.isThinned)).toBe(true);
  });

  it("drops a colliding label and the divider it would straddle", () => {
    // At scale 0.5 the panels are [-43,50] [50,100] [100,193].
    const panels = buildDateAxisPanels(threeDays(), 0.5, 0, VIEWPORT_WIDTH);
    const dropped = panels.filter((p) => p.isThinned);

    expect(dropped.map((p) => p.label)).toEqual(["Aug 5, 2024"]);
    // The right filler's boundary is not an interior divider.
    expect(panels[0].hasRightDivider).toBe(true);
  });

  it("always keeps the leftmost visible label", () => {
    for (let offsetX = -600; offsetX <= 600; offsetX += 7) {
      const panels = buildDateAxisPanels(
        threeDays(),
        0.5,
        offsetX,
        VIEWPORT_WIDTH
      );
      if (panels.length > 0) {
        expect(panels[panels.length - 1].isThinned).toBe(false);
      }
    }
  });

  // Drawing at a scale the buckets were not walked at is the mid-gesture case.
  it.each([
    ["evenly sized", threeDays()],
    ["one wide oldest", wideOldest()],
    ["both terminals clamped", narrowTerminals()],
  ])("holds its invariants across a zoom sweep (%s)", (_name, buckets) => {
    for (let scale = 0.02; scale <= 1.5; scale += 0.01) {
      const panels = buildDateAxisPanels(buckets, scale, 40, VIEWPORT_WIDTH);

      for (const panel of panels) {
        expect(panel.right).toBeGreaterThan(panel.left);
        // A dropped label leaves nothing for the dashed sticky edge to mark.
        if (panel.stickyEdgeX !== null) {
          expect(panel.isThinned).toBe(false);
          expect(panel.labelX + panel.labelWidth).toBeLessThanOrEqual(
            panel.right
          );
        }
      }
      for (let i = 0; i + 1 < panels.length; i += 1) {
        expect(panels[i + 1].right).toBeCloseTo(panels[i].left);
      }

      const shown = panels.filter((panel) => !panel.isThinned);
      expect(shown.length).toBeGreaterThanOrEqual(panels.length > 0 ? 1 : 0);
      for (let i = 0; i + 1 < shown.length; i += 1) {
        // Apart, not merely non-overlapping: touching labels read as one.
        expect(
          shown[i + 1].labelX +
            shown[i + 1].labelWidth +
            DATE_AXIS_LABEL_INSET_PX
        ).toBeLessThanOrEqual(shown[i].labelX);
      }
    }
  });
});

describe("date axis geometry", () => {
  it("is 32px tall with no top border and a 1px bottom border", () => {
    expect(DATE_AXIS_HEIGHT_PX).toBe(32);
    expect(DATE_AXIS_PANEL_TOP_PX).toBe(0);
    expect(DATE_AXIS_PANEL_BOTTOM_PX + DATE_AXIS_BORDER_PX).toBe(
      DATE_AXIS_HEIGHT_PX
    );
    expect(DATE_AXIS_BORDER_PX).toBe(1);
  });
});
