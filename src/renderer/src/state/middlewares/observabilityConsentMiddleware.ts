// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import log from "electron-log/renderer";

import { initStore } from "../slices/globalSlice";
import {
  consentChosen,
  consentPersisted,
  observabilityLoaded,
} from "../slices/observabilitySlice";

import type { AppDispatch, RootState } from "../store";
import type {
  ObservabilityConsentChoice,
  ObservabilityConsentSetResult,
} from "@shared/observability";

const loadObservability = async (dispatch: AppDispatch): Promise<void> => {
  // Older or open-source builds may not expose these; that means "not remote".
  if (
    typeof window.api.getObservabilityCapabilities !== "function" ||
    typeof window.api.getObservabilityConsent !== "function"
  ) {
    return;
  }

  try {
    const [capabilities, consent] = await Promise.all([
      window.api.getObservabilityCapabilities(),
      window.api.getObservabilityConsent(),
    ]);
    dispatch(
      observabilityLoaded({
        remote: capabilities.remote,
        choice: consent.choice,
        needsPrompt: consent.needsPrompt,
      })
    );
  } catch (error) {
    log.warn("[observability] Could not load consent state.", error);
  }
};

const callSetConsent = (
  choice: ObservabilityConsentChoice
): Promise<ObservabilityConsentSetResult> => {
  try {
    return window.api.setObservabilityConsent(choice);
  } catch (error) {
    return Promise.reject(error);
  }
};

export const observabilityConsentMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  // One write in flight at a time: main does not order overlapping calls, and
  // a grant waits on a native dialog, so a later deny could otherwise land first.
  // Only grants are serialised (each waits on a native dialog); a deny never
  // occupies this slot, so it cannot release a queued grant early.
  let grantInFlight = false;
  let queued: ObservabilityConsentChoice | undefined;
  // Bumped per choice; only the answer to the newest choice reaches the store.
  let latestRequest = 0;
  let storedChoice: ObservabilityConsentChoice | undefined;

  const send = (choice: ObservabilityConsentChoice): void => {
    const isGrant = choice === "granted";
    if (isGrant) grantInFlight = true;
    const request = latestRequest;
    const settle = (persisted: {
      choice?: ObservabilityConsentChoice;
      saved: boolean;
    }): void => {
      // An older answer must not overwrite what a newer one stored.
      if (request === latestRequest) storedChoice = persisted.choice;
      if (isGrant) {
        grantInFlight = false;
        const next = queued;
        queued = undefined;
        if (next) {
          send(next);
          return;
        }
      }
      // A newer choice is already on its way; this answer would flicker the switch back.
      if (request === latestRequest) {
        storeApi.dispatch(consentPersisted(persisted));
      }
    };
    void callSetConsent(choice)
      .then((result) => ({
        choice: result.state.choice,
        // A declined grant is the user's answer, not a failed save.
        saved: result.saved || !!result.declined,
      }))
      .catch((error) => {
        log.warn("[observability] Could not save consent choice.", error);
        return { choice: storedChoice, saved: false };
      })
      .then(settle);
  };

  return (next) => (action) => {
    const result = next(action);

    if (initStore.match(action)) {
      void loadObservability(storeApi.dispatch);
    }

    if (observabilityLoaded.match(action)) {
      storedChoice = action.payload.choice;
    }

    if (
      consentChosen.match(action) &&
      storeApi.getState().observability.remote
    ) {
      latestRequest++;
      // Turning sharing off must not wait behind a grant's open dialog; main
      // makes a pending grant lose to any deny that arrives meanwhile.
      if (action.payload === "denied") {
        queued = undefined;
        send(action.payload);
      } else if (grantInFlight) queued = action.payload;
      else send(action.payload);
    }

    return result;
  };
};
