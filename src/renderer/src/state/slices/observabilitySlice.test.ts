// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, it } from "vitest";

import observabilityReducer, {
  closePrivacySettings,
  consentChosen,
  consentPersisted,
  initialStateValue,
  observabilityLoaded,
  openPrivacySettings,
  type IObservabilityState,
} from "./observabilitySlice";
import { sliceTester } from "../../utils/sliceTester";

import type { Tester } from "../../utils/sliceTester";

describe("observabilitySlice", () => {
  let tester: Tester<IObservabilityState>;

  beforeEach(() => {
    tester = sliceTester(observabilityReducer);
  });

  it("opens the consent dialog when remote and a prompt is needed", () => {
    tester(
      initialStateValue,
      observabilityLoaded({ remote: true, needsPrompt: true }),
      { ...initialStateValue, remote: true, consentDialogOpen: true }
    );
  });

  it("keeps the dialog closed when a choice is already recorded", () => {
    tester(
      initialStateValue,
      observabilityLoaded({
        remote: true,
        choice: "granted",
        needsPrompt: false,
      }),
      { ...initialStateValue, remote: true, choice: "granted" }
    );
  });

  it("never opens the dialog when not remote", () => {
    tester(
      initialStateValue,
      observabilityLoaded({ remote: false, needsPrompt: true }),
      initialStateValue
    );
  });

  it("records the choice and closes the dialog", () => {
    tester(
      { ...initialStateValue, remote: true, consentDialogOpen: true },
      consentChosen("denied"),
      { ...initialStateValue, remote: true, choice: "denied" }
    );
  });

  it("takes the stored choice once it is saved", () => {
    tester(
      { ...initialStateValue, remote: true, choice: "granted" },
      consentPersisted({ choice: "granted", saved: true }),
      { ...initialStateValue, remote: true, choice: "granted" }
    );
  });

  it("reverts to the stored choice and flags a failed save", () => {
    tester(
      { ...initialStateValue, remote: true, choice: "granted" },
      consentPersisted({ choice: "denied", saved: false }),
      {
        ...initialStateValue,
        remote: true,
        choice: "denied",
        consentSaveFailed: true,
      }
    );
  });

  it("clears the failure flag after a later save succeeds", () => {
    tester(
      { ...initialStateValue, choice: "denied", consentSaveFailed: true },
      consentPersisted({ choice: "denied", saved: true }),
      { ...initialStateValue, choice: "denied" }
    );
  });

  it("clears the choice when nothing is stored", () => {
    tester(
      { ...initialStateValue, choice: "granted" },
      consentPersisted({ saved: false }),
      { ...initialStateValue, consentSaveFailed: true }
    );
  });

  it("opens and closes privacy settings", () => {
    tester(initialStateValue, openPrivacySettings(), {
      ...initialStateValue,
      privacyOpen: true,
    });
    tester(
      { ...initialStateValue, privacyOpen: true },
      closePrivacySettings(),
      initialStateValue
    );
  });
});
