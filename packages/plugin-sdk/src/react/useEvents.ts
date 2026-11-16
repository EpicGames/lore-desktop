// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Subscribes to a host event for the lifetime of a plugin surface subtree.
//
// Inline arrow handlers change identity every render; depending the effect
// on `handler` would re-subscribe each time, and because subscribe is an
// async IPC round-trip that opens a window where events are dropped. We
// instead keep the latest handler in a ref and subscribe only per
// `[bridge, type]`, so each fire reaches the newest handler without churn.
//
// Undeclared events reject at subscribe time; the hook re-throws (authors
// wanting graceful degradation catch it or declare the event).

import { useEffect, useMemo, useRef } from "react";

import { useBridge } from "./_internal";

import type { Disposable, EventHandler, EventType } from "../types";

export function useEvents<T extends EventType>(
  type: T,
  handler: EventHandler<T>
): Disposable {
  const bridge = useBridge();
  const handlerRef = useRef(handler);
  // Current unsubscribe + a guard flag suppressing cleanup when dispose()
  // already released the subscription. Both are mutated by the effect and
  // the returned Disposable, so they live in a ref rather than state.
  const subscriptionRef = useRef<{
    disposable: Disposable | null;
    disposedByCaller: boolean;
  }>({ disposable: null, disposedByCaller: false });

  // Update in an effect, not during render, so a discarded concurrent
  // render can't stomp the ref with a never-committed closure.
  useEffect(() => {
    handlerRef.current = handler;
  });

  useEffect(() => {
    const sub = subscriptionRef.current;
    sub.disposedByCaller = false;
    sub.disposable = bridge.events.on(type, (payloads) => {
      handlerRef.current(payloads as Parameters<EventHandler<T>>[0]);
    });
    return () => {
      // Caller's Disposable already released it; skip the redundant call.
      if (sub.disposedByCaller) return;
      sub.disposable?.dispose();
      sub.disposable = null;
    };
  }, [bridge, type]);

  // Stable Disposable identity across renders; a fresh object each render
  // would invalidate caller effects that depend on it.
  return useMemo<Disposable>(
    () => ({
      dispose() {
        const sub = subscriptionRef.current;
        if (sub.disposedByCaller) return;
        sub.disposedByCaller = true;
        sub.disposable?.dispose();
        sub.disposable = null;
      },
    }),
    []
  );
}
