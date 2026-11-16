// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

let canvas: HTMLCanvasElement | undefined;
const widthCache = new Map<string, number>();

export const clearLabelWidthCache = (): void => {
  widthCache.clear();
};

// Lazy so the module stays import-safe where there is no DOM at all.
const ensureCanvas = (): HTMLCanvasElement => {
  if (!canvas) {
    canvas = document.createElement("canvas");
    // Otherwise a width measured against the fallback face is cached all session.
    void document.fonts?.ready.then(clearLabelWidthCache);
  }
  return canvas;
};

export const measureLabelWidth = (text: string, font: string): number => {
  const key = `${font}\0${text}`;
  const cached = widthCache.get(key);
  if (cached !== undefined) {
    return cached;
  }

  const ctx = ensureCanvas().getContext("2d");
  if (!ctx) {
    return 0;
  }

  ctx.font = font;
  const width = ctx.measureText(text).width;
  widthCache.set(key, width);
  return width;
};
