// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import {
  RMB_TAP_THRESHOLD_PX,
  resolveRmbTap,
  shouldIgnoreGestureEnd,
} from "./resolveRmbTap";

describe("shouldIgnoreGestureEnd", () => {
  const start = { clientX: 100, clientY: 50, target: null };

  it("ignores a wheel-driven end while a press is in flight", () => {
    expect(shouldIgnoreGestureEnd(start, new WheelEvent("wheel"))).toBe(true);
  });

  it("ignores a mousemove-driven end while a press is in flight", () => {
    expect(shouldIgnoreGestureEnd(start, new MouseEvent("mousemove"))).toBe(
      true
    );
  });

  it("acts on the release that ends the press", () => {
    expect(shouldIgnoreGestureEnd(start, new MouseEvent("mouseup"))).toBe(
      false
    );
  });

  it("acts on a wheel-driven end when no press is in flight", () => {
    expect(shouldIgnoreGestureEnd(null, new WheelEvent("wheel"))).toBe(false);
  });
});

describe("resolveRmbTap", () => {
  const createTarget = () => document.createElement("div");

  const endedAt = (clientX: number, clientY: number) =>
    new MouseEvent("mouseup", { button: 2, clientX, clientY });

  it("reports a tap at the end coordinates when the gesture never moved", () => {
    const target = createTarget();

    expect(
      resolveRmbTap({ clientX: 100, clientY: 50, target }, endedAt(100, 50))
    ).toEqual({ target, clientX: 100, clientY: 50 });
  });

  it("reports a tap when the drift is exactly at the threshold", () => {
    const target = createTarget();

    expect(
      resolveRmbTap(
        { clientX: 100, clientY: 50, target },
        endedAt(100 + RMB_TAP_THRESHOLD_PX, 50)
      )
    ).toEqual({ target, clientX: 105, clientY: 50 });
  });

  it("reports a tap for diagonal drift inside the threshold radius", () => {
    const target = createTarget();

    expect(
      resolveRmbTap(
        { clientX: 100, clientY: 50, target },
        endedAt(100 + 3, 50 + 4)
      )
    ).toEqual({ target, clientX: 103, clientY: 54 });
  });

  it("returns null when the drift is one pixel past the threshold", () => {
    expect(
      resolveRmbTap(
        { clientX: 100, clientY: 50, target: createTarget() },
        endedAt(100 + RMB_TAP_THRESHOLD_PX + 1, 50)
      )
    ).toBeNull();
  });

  it("returns null when diagonal drift escapes the threshold radius", () => {
    expect(
      resolveRmbTap(
        { clientX: 100, clientY: 50, target: createTarget() },
        endedAt(100 + 4, 50 + 4)
      )
    ).toBeNull();
  });

  it("returns null when no gesture start was recorded", () => {
    expect(resolveRmbTap(null, endedAt(100, 50))).toBeNull();
  });

  it("returns null when the recorded target is not an Element", () => {
    expect(
      resolveRmbTap(
        { clientX: 100, clientY: 50, target: document },
        endedAt(100, 50)
      )
    ).toBeNull();
  });

  it("returns null when the gesture start has no target", () => {
    expect(
      resolveRmbTap(
        { clientX: 100, clientY: 50, target: null },
        endedAt(100, 50)
      )
    ).toBeNull();
  });

  it("returns null when the gesture ended without a source event", () => {
    expect(
      resolveRmbTap(
        { clientX: 100, clientY: 50, target: createTarget() },
        undefined
      )
    ).toBeNull();
  });

  it("returns null when the gesture ended on a wheel event", () => {
    expect(
      resolveRmbTap(
        { clientX: 100, clientY: 50, target: createTarget() },
        new WheelEvent("wheel", { clientX: 100, clientY: 50 })
      )
    ).toBeNull();
  });

  it("returns null when the gesture ended on a mousemove", () => {
    expect(
      resolveRmbTap(
        { clientX: 100, clientY: 50, target: createTarget() },
        new MouseEvent("mousemove", { clientX: 100, clientY: 50 })
      )
    ).toBeNull();
  });

  it("returns null when the gesture ended on a non-mouse event", () => {
    expect(
      resolveRmbTap(
        { clientX: 100, clientY: 50, target: createTarget() },
        new Event("end")
      )
    ).toBeNull();
  });
});
