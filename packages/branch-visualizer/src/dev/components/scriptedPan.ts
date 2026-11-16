// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

const SETTLE_FRAMES = 2;
const PAN_STEPS = 60;
const PAN_STEP_PX = 10;
const WHEEL_TICKS = 5;
const WHEEL_DELTA_Y = 100;
const RIGHT_BUTTON = 2;

const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

const withView = <T extends Event>(event: T): T => {
  Object.defineProperty(event, "view", { value: window });
  return event;
};

const mouse = (
  type: "mousedown" | "mousemove" | "mouseup",
  clientX: number,
  clientY: number
) =>
  withView(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      button: RIGHT_BUTTON,
      buttons: type === "mouseup" ? 0 : RIGHT_BUTTON,
      clientX,
      clientY,
    })
  );

const wheel = (deltaY: number, clientX: number, clientY: number) =>
  withView(
    new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaY,
      deltaMode: 0,
      clientX,
      clientY,
    })
  );

export const scriptedPan = async (
  svg: SVGSVGElement,
  refit: () => void
): Promise<void> => {
  refit();
  for (let i = 0; i < SETTLE_FRAMES; i += 1) {
    await nextFrame();
  }

  const rect = svg.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  svg.dispatchEvent(mouse("mousedown", centerX, centerY));
  for (let step = 1; step <= PAN_STEPS; step += 1) {
    await nextFrame();
    window.dispatchEvent(
      mouse("mousemove", centerX + step * PAN_STEP_PX, centerY)
    );
  }
  window.dispatchEvent(
    mouse("mouseup", centerX + PAN_STEPS * PAN_STEP_PX, centerY)
  );

  for (let tick = 0; tick < WHEEL_TICKS; tick += 1) {
    await nextFrame();
    svg.dispatchEvent(wheel(WHEEL_DELTA_Y, centerX, centerY));
  }
  for (let tick = 0; tick < WHEEL_TICKS; tick += 1) {
    await nextFrame();
    svg.dispatchEvent(wheel(-WHEEL_DELTA_Y, centerX, centerY));
  }
  await nextFrame();
};
