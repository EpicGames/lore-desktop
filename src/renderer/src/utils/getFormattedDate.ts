// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { differenceInMonths, format, formatDistanceToNow } from "date-fns";

export const getFormattedDate = (timestamp: number) => {
  const givenDate = new Date(timestamp);
  const now = new Date();

  // date-fns counts whole months rather than calendar boundaries, so Aug 31
  // read on Sep 1 stays "1 day ago" instead of flipping to an absolute date.
  if (differenceInMonths(now, givenDate) < 1) {
    return formatDistanceToNow(givenDate, {
      addSuffix: true,
    });
  }

  // Carry the year on older dates: the repo list shows years-old entries, and
  // "MMM d" alone renders 2024 and 2026 identically.
  return givenDate.getFullYear() === now.getFullYear()
    ? format(givenDate, "MMM d")
    : format(givenDate, "MMM d, yyyy");
};
