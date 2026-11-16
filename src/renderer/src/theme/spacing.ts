// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export type TSpacingInput = number | number[];

export type TSpacingArgs = readonly [number?, number?, number?, number?];

export const createSpacing = (factor = 4) => {
  const spacing = (...args: TSpacingArgs) => {
    if (!args.length) {
      return `${factor}px`;
    } else {
      return args
        .map((arg) => {
          return `${factor * (arg ?? 1)}px`;
        })
        .join(" ");
    }
  };
  return spacing;
};

export const spacing = createSpacing();
