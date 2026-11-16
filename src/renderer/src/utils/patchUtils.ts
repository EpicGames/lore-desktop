// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { gitDiffParse } from "@renderer/utils/highlight/gitDiffParse";
import { createTwoFilesPatch } from "diff";

import type { Change } from "@renderer/utils/highlight/gitDiffParse";

const normalizePatch = (patch: string): string => {
  const lf = patch.replace(/\r\n/g, "\n");
  const lines = lf.split("\n");
  const start = lines.findIndex((l) => l.startsWith("--- "));
  const sliced = start >= 0 ? lines.slice(start) : lines;
  return sliced.join("\n").replace(/\n(?=\n)/g, "\n ");
};

export function diffBaseToTarget(
  path: string,
  base: string,
  target: string
): Change[] {
  const raw = createTwoFilesPatch(path, path, base, target, "", "", {
    context: 3,
  });
  const normalized = normalizePatch(raw);
  return gitDiffParse(`diff --git a${path} b${path}\n${normalized}`).output;
}
