// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

const toHex8 = (n: number): string => (n >>> 0).toString(16).padStart(8, "0");

const stringSeed = (input: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

// Ids have to pass for real Lore hashes: 64 hex chars, unique per label, and
// derivable without adding a crypto dependency to the dev app.
export const generateHexId = (label: string): string => {
  let seed = stringSeed(label);
  let hex = "";
  while (hex.length < 64) {
    seed = Math.imul(seed ^ (seed >>> 13), 0x5bd1e995) >>> 0;
    hex += toHex8(seed);
  }
  return hex.slice(0, 64);
};
