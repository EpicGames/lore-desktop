// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag, LoreLogLevel } from "@lore-vcs/sdk/types/enums";
import {
  classifyLockWait,
  isCallerRelevantEvent,
  lockWaitedSeconds,
} from "@shared/loreLogRelevance";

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

const lockWaitMessage = (path: string, seconds = 5) =>
  `Still waiting for lock "${path}" held by another process after ${seconds} seconds`;

describe("classifyLockWait", () => {
  const repo = "/Users/me/projects/game";

  it("classifies the open repository's .lore lock as the repository", () => {
    expect(
      classifyLockWait(lockWaitMessage(`${repo}/.lore/immutable/lock`), repo)
    ).toBe("repository");
  });

  it("classifies a legacy .urc lock as the repository, trailing slash or not", () => {
    expect(
      classifyLockWait(
        lockWaitMessage(`${repo}/.urc/immutable/lock`),
        `${repo}/`
      )
    ).toBe("repository");
  });

  it("classifies the shared store lock", () => {
    expect(
      classifyLockWait(
        lockWaitMessage(
          "/Users/me/Library/Application Support/com.epicgames.lore/shared_store/host/shared_store/immutable/lock"
        ),
        repo
      )
    ).toBe("shared-store");
  });

  it("classifies a Windows shared store lock written with backslashes", () => {
    expect(
      classifyLockWait(
        lockWaitMessage(
          "C:\\Users\\me\\AppData\\Roaming\\lore\\shared_store\\immutable\\lock"
        ),
        "C:\\work\\game"
      )
    ).toBe("shared-store");
  });

  it("classifies a Windows repository lock written with backslashes", () => {
    expect(
      classifyLockWait(
        lockWaitMessage("C:\\work\\game\\.lore\\immutable\\lock"),
        "C:\\work\\game"
      )
    ).toBe("repository");
  });

  it("prefers the repository when it sits under a shared_store folder", () => {
    const nested = "/data/shared_store/game";
    expect(
      classifyLockWait(
        lockWaitMessage(`${nested}/.lore/immutable/lock`),
        nested
      )
    ).toBe("repository");
  });

  it("does not take a sibling repository sharing a name prefix for this one", () => {
    expect(
      classifyLockWait(
        lockWaitMessage(`${repo}-other/.lore/immutable/lock`),
        repo
      )
    ).toBe("unknown");
  });

  it("returns unknown for another path, no quoted path, or no message", () => {
    expect(classifyLockWait(lockWaitMessage("/tmp/elsewhere/lock"), repo)).toBe(
      "unknown"
    );
    expect(classifyLockWait("Waiting for lock on repository", repo)).toBe(
      "unknown"
    );
    expect(classifyLockWait(undefined, repo)).toBe("unknown");
    expect(
      classifyLockWait(lockWaitMessage(`${repo}/.lore/immutable/lock`), "")
    ).toBe("unknown");
  });
});

describe("lockWaitedSeconds", () => {
  it("reads how long Lore had already waited", () => {
    expect(lockWaitedSeconds(lockWaitMessage("/x/lock", 5))).toBe(5);
  });

  it("is 0 when the message carries no duration", () => {
    expect(lockWaitedSeconds("Waiting for lock")).toBe(0);
    expect(lockWaitedSeconds(undefined)).toBe(0);
  });
});
