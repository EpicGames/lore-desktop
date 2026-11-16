// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { StoreEnhancer } from "@reduxjs/toolkit";

// rAF is absent in the node test environment.
const scheduleFlush = (flush: () => void) => {
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(flush);
    return;
  }
  setTimeout(flush, 0);
};

// react-redux re-runs every mounted useSelector per notification, so a load burst of
// hundreds of dispatches cost hundreds of O(N) selector passes in one task. One
// notification per frame makes it one pass; dispatch/getState stay synchronous.
// Not autoBatchEnhancer: it flushes on any action not tagged SHOULD_AUTOBATCH.
export const frameBatchedNotificationsEnhancer: StoreEnhancer =
  (createStore) => (reducer, preloadedState) => {
    const store = createStore(reducer, preloadedState);
    // One entry per subscribe call rather than a Set of functions: Redux lets the same
    // function register twice, and each unsubscribe must drop only its own registration.
    let registrations: { listener: () => void; active: boolean }[] = [];
    let flushScheduled = false;

    const flush = () => {
      flushScheduled = false;
      // Snapshot so subscribing during a flush doesn't notify in the same pass, and
      // re-check `active` so a listener unsubscribed mid-flush isn't called.
      for (const registration of [...registrations]) {
        if (registration.active) registration.listener();
      }
    };

    store.subscribe(() => {
      if (flushScheduled) return;
      flushScheduled = true;
      scheduleFlush(flush);
    });

    return {
      ...store,
      subscribe: (listener: () => void) => {
        const registration = { listener, active: true };
        registrations.push(registration);
        return () => {
          if (!registration.active) return;
          registration.active = false;
          registrations = registrations.filter(
            (entry) => entry !== registration
          );
        };
      },
    };
  };
