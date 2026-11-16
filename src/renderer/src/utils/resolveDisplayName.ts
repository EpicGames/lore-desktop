// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18nInstance from "@renderer/utils/i18n";
import { splitUserIds } from "@renderer/utils/userInfoBatcher";

// Local-only authors can't be resolved — there is no server — and are stored
// as the raw config `identity`. A copied repo can carry someone else's, so
// only the repo's own identity reads as "You"; any other id shows verbatim.
// Without both ids there is nothing to contradict "You", so it stays.
// Comma-separated `*-by` lists are mapped part by part.
export const localOnlyAuthorName = (
  userId: string | undefined,
  localIdentity: string | undefined
): string => {
  const you = i18nInstance.t("current.user");
  if (!userId || !localIdentity) return you;
  const parts = splitUserIds(userId);
  if (parts.length === 0) return you;
  return parts.map((id) => (id === localIdentity ? you : id)).join(", ");
};

export const resolveDisplayName = ({
  isLocalOnly,
  localIdentity,
  userId,
  resolvedName,
}: {
  isLocalOnly: boolean;
  localIdentity?: string;
  userId?: string;
  resolvedName?: string;
}): string =>
  isLocalOnly
    ? localOnlyAuthorName(userId, localIdentity)
    : (resolvedName ?? `[${i18nInstance.t("unknown.user")}]`);
