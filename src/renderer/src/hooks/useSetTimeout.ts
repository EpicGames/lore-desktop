// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useCallback, useEffect, useRef } from "react";

export const useSetTimeout = <T extends unknown[]>(
  cb: (...args: T) => unknown,
  defaultDelay: number,
  runImmediately = false
) => {
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callback = useRef<(...args: T) => unknown>(cb);

  useEffect(() => {
    callback.current = cb;
  }, [cb]);

  const startTimeoutWithDelay = useCallback((delay: number, ...args: T) => {
    if (timeout.current) {
      clearTimeout(timeout.current);
    }
    timeout.current = setTimeout(() => {
      callback.current(...args);
      timeout.current = null;
    }, delay);
  }, []);

  const startTimeout = useCallback(
    (...args: T) => startTimeoutWithDelay(defaultDelay, ...args),
    [startTimeoutWithDelay, defaultDelay]
  );

  const stopTimeout = useCallback(() => {
    if (timeout.current) {
      clearTimeout(timeout.current);
    }
    timeout.current = null;
  }, []);

  useEffect(() => {
    if (runImmediately) {
      Reflect.apply(startTimeout, this, []);
    }

    return stopTimeout;
  }, [runImmediately, startTimeout, stopTimeout]);

  return {
    startTimeout,
    startTimeoutWithDelay,
    stopTimeout,
    timeout,
  };
};
