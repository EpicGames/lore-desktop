// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it } from "vitest";

import { redactLoreEvent } from "./redactLoreEvent";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

const tokenEvent = {
  tag: LoreEventTag.AUTH_USER_TOKEN,
  data: {
    id: "user-1",
    name: "Ada",
    token: "eyJhbGciOi.secret.sig",
    preferredUsername: "ada",
    expires: 1_900_000_000_000,
  },
} as unknown as LoreEvent;

describe("redactLoreEvent", () => {
  it("blanks the identity token and keeps the metadata the UI reads", () => {
    const redacted = redactLoreEvent(tokenEvent) as typeof tokenEvent & {
      data: Record<string, unknown>;
    };

    expect(redacted.data).toEqual({
      id: "user-1",
      name: "Ada",
      token: "",
      preferredUsername: "ada",
      expires: 1_900_000_000_000,
    });
  });

  it("does not mutate the SDK's event", () => {
    redactLoreEvent(tokenEvent);

    expect((tokenEvent.data as { token: string }).token).toBe(
      "eyJhbGciOi.secret.sig"
    );
  });

  it("passes other events through untouched", () => {
    const log = {
      tag: LoreEventTag.LOG,
      data: { message: "token" },
    } as unknown as LoreEvent;

    expect(redactLoreEvent(log)).toBe(log);
  });
});
