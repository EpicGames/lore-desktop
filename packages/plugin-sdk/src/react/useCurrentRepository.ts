// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Reactive hook returning the current repository descriptor or null.
// Subscribes to the `repository.current` data key (replay-1: the callback
// fires immediately with the current value, then on every change) and
// degrades to null without throwing when the plugin lacks the required
// capability, so a denied subscription never blocks rendering.
import { useEffect, useState } from "react";

import { useBridge } from "./_internal";

export interface RepositoryInfo {
  readonly path: string;
  readonly name: string;
  readonly localOnly: boolean;
}

export function useCurrentRepository(): RepositoryInfo | null {
  const bridge = useBridge();
  const [repo, setRepo] = useState<RepositoryInfo | null>(null);

  useEffect(() => {
    try {
      const sub = bridge.data.on("repository.current", (value) => {
        setRepo(value);
      });
      return () => {
        sub.dispose();
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      try {
        bridge.log("warn", [
          `useCurrentRepository: could not subscribe to data key "repository.current": ${message}`,
        ]);
      } catch {
        // Bridge was disposed between render and effect; nothing to log to.
      }
    }
  }, [bridge]);

  return repo;
}
