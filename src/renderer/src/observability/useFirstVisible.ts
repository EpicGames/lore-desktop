// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useLayoutEffect, useRef } from "react";

import { afterPaint } from "./markAfterPaint";

import type { OperationHandle } from "./operation";

export function useFirstVisible(
  operation: OperationHandle | undefined,
  ready: boolean
): void {
  const markedRef = useRef<OperationHandle | undefined>(undefined);

  useLayoutEffect(() => {
    if (!operation || !ready || markedRef.current === operation) return;

    const mark = (fallback: boolean): void => {
      markedRef.current = operation;
      operation.markFirstVisible(fallback);
    };
    return afterPaint(() => mark(false), { onFallback: () => mark(true) });
  }, [operation, ready]);
}
