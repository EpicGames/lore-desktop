// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const getUserInitials = (fullName?: string) => {
  if (!fullName) return "";

  const namesList = fullName
    .trim()
    .replace(/^\[|\]$/g, "")
    .split(" ");
  const maximumTwoNames = namesList.filter(
    (_, index) => index === 0 || index === namesList.length - 1
  );
  const initialsList = maximumTwoNames.map((name) =>
    name.charAt(0).toUpperCase()
  );

  return initialsList.join("");
};
