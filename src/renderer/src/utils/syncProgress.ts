// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";

import type {
  LoreEvent,
  LoreRevisionSyncProgressEventData,
} from "@lore-vcs/sdk/types/events";

export type SyncPhase = "resolving" | "discovering" | "writing" | "finishing";

export interface SyncProgress {
  phase: SyncPhase;
  // 0-100, and absent whenever the phase has no usable total — which is what
  // the toast renders as an indeterminate bar.
  value?: number;
  filesDone?: number;
  filesTotal?: number;
}

// Where a sync starts: the target revision is still being resolved, so there is
// nothing to measure yet.
export const initialSyncProgress: SyncProgress = { phase: "resolving" };

// Phases only ever move forward. A branchSwitch streams its target resolution
// and its file realization through the same command, so a trailing
// REVISION_SYNC_TARGET must not drag a bar that is already writing back to
// discovery.
const phaseRank: Record<SyncPhase, number> = {
  resolving: 0,
  discovering: 1,
  writing: 2,
  finishing: 3,
};

function toPercent(done: number, total: number): number {
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}

// Bytes describe the remaining work far better than file counts do (one 2 GB
// asset against two thousand tiny ones), so they win whenever the SDK has a
// byte total. Both totals can be 0 — a sync with nothing to realize — and then
// there is no honest percentage to show.
function realizationValue(
  data: LoreRevisionSyncProgressEventData
): number | undefined {
  if (data.bytesUpdateTotal > 0) {
    return toPercent(data.bytesUpdate, data.bytesUpdateTotal);
  }
  const filesTotal = data.fileUpdateTotal + data.fileDeleteTotal;
  if (filesTotal > 0) {
    return toPercent(data.fileUpdate + data.fileDelete, filesTotal);
  }
  return undefined;
}

function isSameProgress(a: SyncProgress, b: SyncProgress): boolean {
  return (
    a.phase === b.phase &&
    a.value === b.value &&
    a.filesDone === b.filesDone &&
    a.filesTotal === b.filesTotal
  );
}

function advance(current: SyncProgress, candidate: SyncProgress): SyncProgress {
  if (phaseRank[candidate.phase] < phaseRank[current.phase]) return current;

  // Within one phase a bar never retreats: realization switches between the
  // byte and file metrics as totals are discovered, and the two disagree. The
  // whole measurement is held together — holding the percentage but taking the
  // candidate's counts would render an 80% bar labelled "8 of 20 files".
  const holdsMeasurement =
    candidate.phase === current.phase &&
    current.value !== undefined &&
    (candidate.value === undefined || candidate.value < current.value);
  const measured = holdsMeasurement ? current : candidate;

  const next: SyncProgress = { phase: candidate.phase };
  if (measured.value !== undefined) next.value = measured.value;
  if (measured.filesDone !== undefined) next.filesDone = measured.filesDone;
  if (measured.filesTotal !== undefined) next.filesTotal = measured.filesTotal;

  // Identity doubles as the "nothing observable changed" signal, so callers can
  // use it to throttle their dispatches.
  return isSameProgress(current, next) ? current : next;
}

// Folds one streamed event into the progress so far. Returns `current` itself
// when the event changes nothing a user could see.
export function nextSyncProgress(
  current: SyncProgress,
  event: LoreEvent
): SyncProgress {
  if (event.tag === LoreEventTag.REVISION_SYNC_TARGET) {
    return advance(current, { phase: "discovering" });
  }

  if (event.tag === LoreEventTag.REVISION_SYNC_PROGRESS) {
    const { data } = event;
    // Discovery carries no counts on purpose. Its totals climb with every
    // event while the toast shows only the phase label, so keeping them would
    // be a Redux dispatch per event for something nobody renders.
    return advance(
      current,
      data.discoveryComplete
        ? {
            phase: "writing",
            value: realizationValue(data),
            filesDone: data.fileUpdate + data.fileDelete,
            filesTotal: data.fileUpdateTotal + data.fileDeleteTotal,
          }
        : { phase: "discovering" }
    );
  }

  // Only branchSwitch emits this; the SDK keeps synchronizing state afterwards,
  // which is unmeasured work the user still waits on.
  if (event.tag === LoreEventTag.BRANCH_SWITCH_END) {
    return advance(current, { phase: "finishing" });
  }

  return current;
}

// One report per observable change, and none at all for an event that moves
// nothing a user could see. The starting phase is not reported: the row is born
// with it at the thunk's /pending (backgroundProcessesMiddleware).
export function createSyncProgressReporter(
  report: (progress: SyncProgress) => void
): (event: LoreEvent) => void {
  let current = initialSyncProgress;

  return (event: LoreEvent) => {
    const next = nextSyncProgress(current, event);
    if (next === current) return;
    current = next;
    report(next);
  };
}
