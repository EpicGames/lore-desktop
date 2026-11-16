// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { describe, expect, it, vi } from "vitest";

import {
  createSyncProgressReporter,
  initialSyncProgress,
  nextSyncProgress,
} from "./syncProgress";

import type { SyncProgress } from "./syncProgress";
import type {
  LoreEvent,
  LoreRevisionSyncProgressEventData,
} from "@lore-vcs/sdk/types/events";

// Explicitly typed so a renamed or mistyped SDK field fails the typecheck here
// rather than silently producing a fixture the derivation never matches.
const progressData = (
  fields: Partial<LoreRevisionSyncProgressEventData>
): LoreRevisionSyncProgressEventData => ({
  fileUpdate: 0,
  fileUpdateTotal: 0,
  fileDelete: 0,
  fileDeleteTotal: 0,
  fileAutomerge: 0,
  fileConflict: 0,
  bytesUpdate: 0,
  bytesUpdateTotal: 0,
  discoveryComplete: false,
  ...fields,
});

const progressEvent = (
  fields: Partial<LoreRevisionSyncProgressEventData>
): LoreEvent =>
  ({
    tag: LoreEventTag.REVISION_SYNC_PROGRESS,
    data: progressData(fields),
  }) as unknown as LoreEvent;

const taggedEvent = (tag: LoreEventTag): LoreEvent =>
  ({ tag, data: {} }) as unknown as LoreEvent;

const targetEvent = taggedEvent(LoreEventTag.REVISION_SYNC_TARGET);
const switchEndEvent = taggedEvent(LoreEventTag.BRANCH_SWITCH_END);

const fold = (events: LoreEvent[], from = initialSyncProgress): SyncProgress =>
  events.reduce(nextSyncProgress, from);

describe("nextSyncProgress — phases", () => {
  it("starts indeterminate while the target is resolved", () => {
    expect(initialSyncProgress).toEqual({ phase: "resolving" });
  });

  it("moves to discovering once the target is resolved", () => {
    expect(fold([targetEvent])).toEqual({ phase: "discovering" });
  });

  // The toast renders only the phase label during discovery, so the climbing
  // totals are deliberately dropped — see the "no further reports" case below.
  it("stays indeterminate and countless while discovery is incomplete", () => {
    const progress = fold([
      targetEvent,
      progressEvent({
        fileUpdate: 3,
        fileUpdateTotal: 40,
        fileDelete: 1,
        fileDeleteTotal: 2,
        discoveryComplete: false,
      }),
    ]);

    expect(progress).toEqual({ phase: "discovering" });
  });

  // Defined behaviour: the SDK interleaves target resolution with realization,
  // so a second REVISION_SYNC_TARGET is a no-op rather than a reset.
  it("treats a repeated target event during discovery as a no-op", () => {
    const discovering = fold([targetEvent, progressEvent({})]);

    expect(nextSyncProgress(discovering, targetEvent)).toBe(discovering);
    expect(discovering).toEqual({ phase: "discovering" });
  });

  it("becomes determinate writing once discovery completes", () => {
    const progress = fold([
      progressEvent({
        fileUpdate: 5,
        fileUpdateTotal: 10,
        bytesUpdate: 250,
        bytesUpdateTotal: 1000,
        discoveryComplete: true,
      }),
    ]);

    expect(progress).toEqual({
      phase: "writing",
      value: 25,
      filesDone: 5,
      filesTotal: 10,
    });
  });

  it("goes indeterminate again for the unmeasured tail of a branch switch", () => {
    const progress = fold([
      progressEvent({
        fileUpdate: 10,
        fileUpdateTotal: 10,
        discoveryComplete: true,
      }),
      switchEndEvent,
    ]);

    expect(progress).toEqual({ phase: "finishing" });
  });

  // The two work streams of a branchSwitch interleave, so a trailing target
  // event must not drag a writing bar back to discovery.
  it("never moves a phase backwards", () => {
    const writing = fold([
      progressEvent({
        fileUpdate: 4,
        fileUpdateTotal: 8,
        discoveryComplete: true,
      }),
    ]);

    expect(nextSyncProgress(writing, targetEvent)).toBe(writing);
    expect(
      nextSyncProgress(
        writing,
        progressEvent({
          fileUpdate: 5,
          fileUpdateTotal: 8,
          discoveryComplete: false,
        })
      )
    ).toBe(writing);
  });

  it("ignores events that carry no progress", () => {
    expect(
      nextSyncProgress(
        initialSyncProgress,
        taggedEvent(LoreEventTag.REVISION_SYNC_REVISION)
      )
    ).toBe(initialSyncProgress);
    expect(
      nextSyncProgress(initialSyncProgress, taggedEvent(LoreEventTag.COMPLETE))
    ).toBe(initialSyncProgress);
  });
});

describe("nextSyncProgress — percentage", () => {
  it("prefers bytes over file counts", () => {
    // Files say 90%, bytes say 10% — the one big file left is the real wait.
    const progress = fold([
      progressEvent({
        fileUpdate: 9,
        fileUpdateTotal: 10,
        bytesUpdate: 100,
        bytesUpdateTotal: 1000,
        discoveryComplete: true,
      }),
    ]);

    expect(progress.value).toBe(10);
  });

  it("falls back to file counts when no byte total is known", () => {
    const progress = fold([
      progressEvent({
        fileUpdate: 2,
        fileUpdateTotal: 6,
        fileDelete: 1,
        fileDeleteTotal: 2,
        discoveryComplete: true,
      }),
    ]);

    expect(progress.value).toBe(38);
  });

  it("stays indeterminate when every total is zero", () => {
    const progress = fold([progressEvent({ discoveryComplete: true })]);

    expect(progress).toEqual({
      phase: "writing",
      filesDone: 0,
      filesTotal: 0,
    });
    expect(progress.value).toBeUndefined();
  });

  it("clamps a total that lags behind the work done", () => {
    const progress = fold([
      progressEvent({
        bytesUpdate: 2000,
        bytesUpdateTotal: 1000,
        discoveryComplete: true,
      }),
    ]);

    expect(progress.value).toBe(100);
  });

  it("never retreats within the writing phase", () => {
    // Byte totals arriving late drop the computed percentage; the bar holds.
    const progress = fold([
      progressEvent({
        bytesUpdate: 800,
        bytesUpdateTotal: 1000,
        discoveryComplete: true,
      }),
      progressEvent({
        bytesUpdate: 800,
        bytesUpdateTotal: 4000,
        discoveryComplete: true,
      }),
    ]);

    expect(progress.value).toBe(80);
  });

  // A growing total drags the computed percentage down. Holding the bar but
  // taking the new counts would render "80%" next to "8 of 20 files"; the
  // measurement is held whole, then catches up once the work does.
  it("holds the counts that produced a held percentage", () => {
    const eightOfTen = progressEvent({
      fileUpdate: 8,
      fileUpdateTotal: 10,
      discoveryComplete: true,
    });
    const totalGrows = progressEvent({
      fileUpdate: 8,
      fileUpdateTotal: 20,
      discoveryComplete: true,
    });
    const caughtUp = progressEvent({
      fileUpdate: 18,
      fileUpdateTotal: 20,
      discoveryComplete: true,
    });

    expect(fold([eightOfTen])).toEqual({
      phase: "writing",
      value: 80,
      filesDone: 8,
      filesTotal: 10,
    });
    expect(fold([eightOfTen, totalGrows])).toEqual({
      phase: "writing",
      value: 80,
      filesDone: 8,
      filesTotal: 10,
    });
    expect(fold([eightOfTen, totalGrows, caughtUp])).toEqual({
      phase: "writing",
      value: 90,
      filesDone: 18,
      filesTotal: 20,
    });
  });

  it("holds the last percentage when the metric disappears", () => {
    const determinate = fold([
      progressEvent({
        bytesUpdate: 500,
        bytesUpdateTotal: 1000,
        discoveryComplete: true,
      }),
    ]);

    const next = nextSyncProgress(
      determinate,
      progressEvent({ discoveryComplete: true })
    );

    expect(next.value).toBe(50);
  });
});

describe("createSyncProgressReporter", () => {
  // The row is born in the resolving phase at the thunk's /pending, so a report
  // on construction would be a redundant dispatch of what state already holds.
  it("reports nothing until an event moves the progress", () => {
    const report = vi.fn();
    createSyncProgressReporter(report);

    expect(report).not.toHaveBeenCalled();
  });

  it("reports once per observable change and never for a repeat", () => {
    const report = vi.fn();
    const onEvent = createSyncProgressReporter(report);

    const writing = progressEvent({
      fileUpdate: 1,
      fileUpdateTotal: 4,
      discoveryComplete: true,
    });
    onEvent(targetEvent);
    onEvent(writing);
    onEvent(writing);
    onEvent(taggedEvent(LoreEventTag.REVISION_SYNC_REVISION));

    expect(report.mock.calls.map(([progress]) => progress)).toEqual([
      { phase: "discovering" },
      { phase: "writing", value: 25, filesDone: 1, filesTotal: 4 },
    ]);
  });

  // Rounding is the throttle: sub-percent byte movement must not wake Redux.
  it("does not report a change below one percent", () => {
    const report = vi.fn();
    const onEvent = createSyncProgressReporter(report);
    onEvent(
      progressEvent({
        bytesUpdate: 5000,
        bytesUpdateTotal: 1_000_000,
        discoveryComplete: true,
      })
    );
    report.mockClear();

    onEvent(
      progressEvent({
        bytesUpdate: 5001,
        bytesUpdateTotal: 1_000_000,
        discoveryComplete: true,
      })
    );

    expect(report).not.toHaveBeenCalled();
  });

  // Discovery on a large repo emits progress events throughout, all of them
  // rendering the same phase label. One report for entering the phase is all
  // Redux should ever see.
  it("reports once for the whole discovery phase", () => {
    const report = vi.fn();
    const onEvent = createSyncProgressReporter(report);

    onEvent(targetEvent);
    for (const fileUpdateTotal of [10, 250, 1_000, 40_000]) {
      onEvent(progressEvent({ fileUpdateTotal, discoveryComplete: false }));
    }
    onEvent(targetEvent);

    expect(report.mock.calls).toEqual([[{ phase: "discovering" }]]);
  });

  // Holding a retreating percentage holds the counts with it, so there is
  // nothing new to render and nothing to dispatch.
  it("reports nothing while the measurement is held", () => {
    const report = vi.fn();
    const onEvent = createSyncProgressReporter(report);
    onEvent(
      progressEvent({
        fileUpdate: 8,
        fileUpdateTotal: 10,
        discoveryComplete: true,
      })
    );
    report.mockClear();

    onEvent(
      progressEvent({
        fileUpdate: 8,
        fileUpdateTotal: 20,
        discoveryComplete: true,
      })
    );

    expect(report).not.toHaveBeenCalled();
  });
});
