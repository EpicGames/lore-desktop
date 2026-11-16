// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it } from "vitest";

import { classifyFilterExcludeEvent } from "./classifyFilterExcludeEvent";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

const filterExcludeEvent = (path: unknown, reason: unknown): LoreEvent =>
  ({
    tag: LoreEventTag.FILTER_EXCLUDE,
    data: { path, reason },
  }) as unknown as LoreEvent;

describe("classifyFilterExcludeEvent", () => {
  it("classifies reason: true as out-of-view", () => {
    expect(
      classifyFilterExcludeEvent(filterExcludeEvent("src/weapons", true))
    ).toEqual({
      path: "src/weapons",
      isOutOfView: true,
    });
  });

  it("classifies reason: false as ignored", () => {
    expect(
      classifyFilterExcludeEvent(filterExcludeEvent("node_modules", false))
    ).toEqual({
      path: "node_modules",
      isOutOfView: false,
    });
  });

  it("returns null for a non-FILTER_EXCLUDE event", () => {
    const event = {
      tag: LoreEventTag.REPOSITORY_STATUS_FILE,
      data: { path: "a.txt" },
    } as unknown as LoreEvent;

    expect(classifyFilterExcludeEvent(event)).toBeNull();
  });

  it("returns null for an empty or missing path", () => {
    expect(classifyFilterExcludeEvent(filterExcludeEvent("", true))).toBeNull();
    expect(
      classifyFilterExcludeEvent(filterExcludeEvent(undefined, true))
    ).toBeNull();
  });
});
