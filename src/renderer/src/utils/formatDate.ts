// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { format } from "date-fns";

export const formatDate = (date?: Date): string => {
  if (!date) return "Unknown";
  try {
    return format(new Date(date), "MMM d, yyyy HH:mm:ss");
  } catch {
    return "Unknown";
  }
};
