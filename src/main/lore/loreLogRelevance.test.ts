// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag, LoreLogLevel } from "@lore-vcs/sdk/types/enums";
import { isCallerRelevantEvent } from "@shared/loreLogRelevance";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";

function makeLog(
  level: LoreLogLevel,
  message: string,
  location?: string
): LoreEvent {
  return {
    tag: LoreEventTag.LOG,
    data: { level, message, location },
  } as unknown as LoreEvent;
}

describe("isCallerRelevantEvent", () => {
  it("keeps every non-LOG event", () => {
    const complete = {
      tag: LoreEventTag.COMPLETE,
      data: { status: 0 },
    } as unknown as LoreEvent;

    expect(isCallerRelevantEvent(complete)).toBe(true);
  });

  it("drops routine LOG chatter", () => {
    expect(
      isCallerRelevantEvent(
        makeLog(LoreLogLevel.DEBUG, "reading fragment", "lorecore::store")
      )
    ).toBe(false);
    expect(
      isCallerRelevantEvent(makeLog(LoreLogLevel.INFO, "done", "lorecore::cmd"))
    ).toBe(false);
  });

  it("keeps ERROR-level LOGs, the source of the synthesized errorMessage", () => {
    expect(isCallerRelevantEvent(makeLog(LoreLogLevel.ERROR, "it broke"))).toBe(
      true
    );
  });

  // authResult.ts reads this to tell "silently authless" from "authenticated".
  it("keeps the gRPC transport LOG the authless probe depends on", () => {
    expect(
      isCallerRelevantEvent(
        makeLog(
          LoreLogLevel.DEBUG,
          "connecting",
          "lore_transport::grpc::client"
        )
      )
    ).toBe(true);
  });

  // loreLoadRepository.ts turns this into the reauth re-dispatch.
  it("keeps the not-authenticated LOG regardless of level or casing", () => {
    expect(
      isCallerRelevantEvent(
        makeLog(LoreLogLevel.INFO, "NOT AUTHENTICATED", "lorecore::error")
      )
    ).toBe(true);
  });

  // repositoryLockAlertMiddleware turns this into the "repository locked" banner.
  it("keeps the WARN LOG Lore emits while blocked on a repository lock", () => {
    expect(
      isCallerRelevantEvent(
        makeLog(
          LoreLogLevel.WARN,
          'Still waiting for lock "/repo/.lore/immutable/lock" held by another process after 5 seconds',
          "lore_base::fs::lock"
        )
      )
    ).toBe(true);
  });

  it("drops other lore_base::fs::lock LOGs", () => {
    expect(
      isCallerRelevantEvent(
        makeLog(LoreLogLevel.DEBUG, "acquired lock", "lore_base::fs::lock")
      )
    ).toBe(false);
  });

  it("drops an unrelated lorecore::error LOG", () => {
    expect(
      isCallerRelevantEvent(
        makeLog(LoreLogLevel.INFO, "path not found", "lorecore::error")
      )
    ).toBe(false);
  });
});
