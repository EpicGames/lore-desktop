// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ELLIPSIS } from "./constants";

export const truncateLabelText = (
  name: string,
  availableWidth: number,
  measure: (text: string) => number
): string => {
  const fullWidth = measure(name);
  if (fullWidth <= availableWidth) return name;
  let length = Math.floor((name.length * availableWidth) / fullWidth);
  while (
    length > 0 &&
    measure(name.slice(0, length) + ELLIPSIS) > availableWidth
  ) {
    length -= 1;
  }
  if (length > 0) return name.slice(0, length) + ELLIPSIS;
  return ELLIPSIS;
};
