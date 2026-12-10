// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { OBSERVABILITY_SCHEMA_VERSION } from "./types";

import type { MetaChangeOutcome } from "./recordIPC";
import type { MetaChangeCountsRecord } from "./types";

export function createMetaChangeCounts(deps: {
  emit(r: MetaChangeCountsRecord): void;
  nowIso(): string;
}) {
  const counts: Record<MetaChangeOutcome, number> = {
    received: 0,
    droppedOwnWrite: 0,
    droppedInFlight: 0,
  };
  let flushed = false;

  return {
    add(outcome: MetaChangeOutcome): void {
      if (Object.prototype.hasOwnProperty.call(counts, outcome)) {
        counts[outcome]++;
      }
    },

    // One record per session, so a second flush (a repeated shutdown) is a no-op.
    flush(): void {
      if (flushed) return;
      flushed = true;
      try {
        deps.emit({
          kind: "metaChangeCounts",
          schemaVersion: OBSERVABILITY_SCHEMA_VERSION,
          timestamp: deps.nowIso(),
          ...counts,
        });
      } catch {
        // A sink fault must not reach quit.
      }
    },
  };
}
