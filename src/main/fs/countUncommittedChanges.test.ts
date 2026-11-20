// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  countUncommittedChanges,
  UNCOMMITTED_CHECK_TIMEOUT_MS,
} from "./countUncommittedChanges";

import type { LoreEvent } from "@lore-vcs/sdk/types/events";
import type { InvokeArguments, LoreInvokeResult } from "@shared/invoke";

const { runInWorker, cancel } = vi.hoisted(() => ({
  runInWorker: vi.fn(),
  cancel: vi.fn(),
}));

vi.mock("../lore/loreWorkerManager", () => ({ runInWorker, cancel }));
vi.mock("electron-log", () => ({
  default: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const fileEvent = {
  tag: LoreEventTag.REPOSITORY_STATUS_FILE,
  data: {},
} as unknown as LoreEvent;
const otherEvent = { tag: LoreEventTag.LOG, data: {} } as unknown as LoreEvent;

function workerEmitting(events: LoreEvent[], result: LoreInvokeResult) {
  runInWorker.mockImplementation(
    async (_args: InvokeArguments, onEvent: (event: LoreEvent) => void) => {
      events.forEach(onEvent);
      return result;
    }
  );
}

beforeEach(() => {
  runInWorker.mockReset();
  cancel.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("countUncommittedChanges", () => {
  it("counts the changed files a scan of the repository reports", async () => {
    workerEmitting([fileEvent, otherEvent, fileEvent], { status: 0 });

    expect(await countUncommittedChanges("/repos/game")).toBe(2);
    expect(runInWorker.mock.calls[0][0]).toMatchObject({
      loreLibCall: "repositoryStatus",
      repositoryPath: "/repos/game",
      loreLibArgs: { staged: true, scan: true },
    });
  });

  it.each([
    ["the scan fails", { status: 1 }],
    ["the scan is cancelled", { status: 0, cancelled: true }],
  ])("is unknown when %s", async (_label, result) => {
    workerEmitting([fileEvent], result);

    expect(await countUncommittedChanges("/repos/game")).toBeNull();
  });

  it("is unknown when the worker rejects", async () => {
    runInWorker.mockRejectedValue(new Error("worker died"));

    expect(await countUncommittedChanges("/repos/game")).toBeNull();
  });

  it("gives up, and kills the scan, once it runs too long", async () => {
    vi.useFakeTimers();
    runInWorker.mockReturnValue(new Promise(() => {}));

    const count = countUncommittedChanges("/repos/game");
    await vi.advanceTimersByTimeAsync(UNCOMMITTED_CHECK_TIMEOUT_MS);

    expect(await count).toBeNull();
    expect(cancel).toHaveBeenCalledWith(runInWorker.mock.calls[0][0].commandId);
  });
});
