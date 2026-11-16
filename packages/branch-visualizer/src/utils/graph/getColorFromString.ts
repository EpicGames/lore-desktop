// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export type HexColor = `#${string}`;
export const WHITE_HEX: HexColor = "#FFFFFF";
export const BLACK_HEX: HexColor = "#000000";
export const PERSONAL_BRANCH_HEX: HexColor = "#40576F";
export const TEXT_ON_PERSONAL_BRANCH_HEX: HexColor = "#C0C0C0";
export const REWIND_EDGE_HEX: HexColor = "#383838";
export const ARCHIVED_LINEAGE_HEX: HexColor = "#575757";

export const getRelativeLuminance = (hexColor: HexColor): number => {
  const r = parseInt(hexColor.slice(1, 3), 16) / 255;
  const g = parseInt(hexColor.slice(3, 5), 16) / 255;
  const b = parseInt(hexColor.slice(5, 7), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
};

export const getContrastingColor = (bgColor: HexColor): HexColor => {
  const luminance = getRelativeLuminance(bgColor);
  return luminance > 0.179 ? BLACK_HEX : WHITE_HEX;
};

export const stringToColor = (inputString = "default"): HexColor => {
  const hashIdentifier = (identifier: string): number => {
    let hashValue = 5381;

    const identifierUtf8 = new TextEncoder().encode(identifier);
    for (const byte of identifierUtf8) {
      hashValue = (hashValue << 5) + hashValue + byte;
      hashValue = hashValue >>> 0;
    }

    return hashValue;
  };

  const makeFromHSV8 = (h: number, s: number, v: number): HexColor => {
    h = (h / 255) * 360;
    s = s / 255;
    v = v / 255;

    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;

    let rPrime = 0,
      gPrime = 0,
      bPrime = 0;

    if (h >= 0 && h < 60) {
      rPrime = c;
      gPrime = x;
      bPrime = 0;
    } else if (h >= 60 && h < 120) {
      rPrime = x;
      gPrime = c;
      bPrime = 0;
    } else if (h >= 120 && h < 180) {
      rPrime = 0;
      gPrime = c;
      bPrime = x;
    } else if (h >= 180 && h < 240) {
      rPrime = 0;
      gPrime = x;
      bPrime = c;
    } else if (h >= 240 && h < 300) {
      rPrime = x;
      gPrime = 0;
      bPrime = c;
    } else if (h >= 300 && h < 360) {
      rPrime = c;
      gPrime = 0;
      bPrime = x;
    }

    const r = Math.round((rPrime + m) * 255);
    const g = Math.round((gPrime + m) * 255);
    const b = Math.round((bPrime + m) * 255);

    const toHex = (value: number) => value.toString(16).padStart(2, "0");
    const hexColor: HexColor = `#${toHex(r)}${toHex(g)}${toHex(b)}`;

    return hexColor;
  };

  const computeColor = (identifier: string): HexColor => {
    const value = hashIdentifier(identifier);
    let h =
      ((value >> 0) & 0xff) ^
      ((value >> 8) & 0xff) ^
      ((value >> 16) & 0xff) ^
      ((value >> 24) & 0xff);
    if (h === 255) {
      h = 0;
    }
    const s = 128 + ((value >> 8) & 0x7f);
    const v = 128 + ((value >> 16) & 0x7f) / 2;
    return makeFromHSV8(h, s, v);
  };

  return computeColor(inputString);
};
