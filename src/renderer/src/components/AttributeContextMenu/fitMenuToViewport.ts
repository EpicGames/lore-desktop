// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Box the menu opens against; a zero-size box at the cursor for right-clicks.
export type MenuAnchor = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

type Size = { width: number; height: number };

const VIEWPORT_MARGIN = 4;

const placeOnAxis = (
  preferred: number,
  flipped: number,
  size: number,
  viewport: number
) => {
  if (preferred + size <= viewport - VIEWPORT_MARGIN) {
    return preferred;
  }
  if (flipped >= VIEWPORT_MARGIN) {
    return flipped;
  }
  // Fits on neither side: pin to the far edge, but never past the near one so
  // the first items stay reachable.
  return Math.max(VIEWPORT_MARGIN, viewport - VIEWPORT_MARGIN - size);
};

// Opens below/right of the anchor, flips above/left when that overflows, and
// clamps into the viewport when neither side fits.
export const fitMenuToViewport = (
  anchor: MenuAnchor,
  menu: Size,
  viewport: Size
) => ({
  x: placeOnAxis(
    anchor.left,
    anchor.right - menu.width,
    menu.width,
    viewport.width
  ),
  y: placeOnAxis(
    anchor.bottom,
    anchor.top - menu.height,
    menu.height,
    viewport.height
  ),
});
