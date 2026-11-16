// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared implementation of commands.call semantics: wraps a callback-based
// run starter into a single-value Promise. Used by host bridges on both
// sides of the trust boundary (renderer + main).

export interface CallbackRunStarter {
  (cbs: {
    next(value: unknown): void;
    error(err: Error): void;
    complete(): void;
  }): { cancel(): void };
}

export function promisifyCommandRun(
  start: CallbackRunStarter,
  opts?: { signal?: AbortSignal }
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let result: unknown;
    let hasResult = false;

    function settle(): void {
      settled = true;
      cleanup();
    }

    const signal = opts?.signal;
    if (signal?.aborted) {
      const err = new Error("command call aborted");
      err.name = "AbortError";
      reject(err);
      return;
    }

    const run = start({
      next(value: unknown) {
        if (settled) return;
        if (hasResult) {
          // A second next means this is a streaming command misused via call.
          run.cancel();
          settled = true;
          cleanup();
          reject(
            new Error(
              "streaming command invoked via commands.call; use commands.stream"
            )
          );
          return;
        }
        hasResult = true;
        result = value;
      },
      error(err: Error) {
        if (settled) return;
        settle();
        reject(err);
      },
      complete() {
        if (settled) return;
        settle();
        resolve(hasResult ? result : undefined);
      },
    });

    function onAbort(): void {
      if (settled) return;
      run.cancel();
      settle();
      const err = new Error("command call aborted");
      err.name = "AbortError";
      reject(err);
    }

    function cleanup(): void {
      signal?.removeEventListener("abort", onAbort);
    }

    signal?.addEventListener("abort", onAbort);
  });
}
