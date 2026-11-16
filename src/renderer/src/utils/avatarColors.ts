// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { AvatarProps } from "@epicgames/eds-react";

type AvatarColor = Exclude<AvatarProps["color"], undefined>;

const avatarReservedColorGray: AvatarColor = "gray";
export const avatarReservedColors = [avatarReservedColorGray] as const;
type TAvatarReservedColors = (typeof avatarReservedColors)[number];
export type TAvatarColors = Exclude<AvatarColor, TAvatarReservedColors>;

export const avatarColorMapping: Readonly<TAvatarColors[]> = [
  "red",
  "pink",
  "purple",
  "indigo",
  "blue",
  "cyan",
  "green",
  "lime",
  "yellow",
  "amber",
  "orange",
] as const;

export const getAvatarColor = (name?: string): TAvatarColors => {
  if (!name) return "yellow";

  const min = 0;
  const max = avatarColorMapping.length;
  let hash = 0;

  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  hash = Math.abs(hash);
  hash = Math.floor((hash % (max - min)) + min);

  const color = avatarColorMapping[hash];
  return color;
};
