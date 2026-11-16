// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, it, beforeEach } from "vitest";

import updatesReducer, {
  initialStateValue,
  openUpdatesModal,
  closeUpdatesModal,
  setCurrentVersion,
  setUpdateStatus,
  setIsCheckingForUpdates,
  type IUpdatesState,
} from "./updatesSlice";
import { sliceTester } from "../../utils/sliceTester";

import type { Tester } from "../../utils/sliceTester";

describe("updatesSlice", () => {
  let tester: Tester<IUpdatesState>;

  beforeEach(() => {
    tester = sliceTester(updatesReducer);
  });

  it("opens updates modal", () => {
    tester(initialStateValue, openUpdatesModal(), {
      ...initialStateValue,
      modal: { open: true },
    });
  });

  it("closes updates modal", () => {
    const state: IUpdatesState = {
      ...initialStateValue,
      modal: { open: true },
    };
    tester(state, closeUpdatesModal(), {
      ...initialStateValue,
      modal: { open: false },
    });
  });

  it("sets current version", () => {
    tester(initialStateValue, setCurrentVersion("1.2.3"), {
      ...initialStateValue,
      currentVersion: "1.2.3",
    });
  });

  it("sets update status", () => {
    const status = { status: "available" as const, version: "1.2.4" };
    tester(initialStateValue, setUpdateStatus(status), {
      ...initialStateValue,
      updateStatus: status,
      isCheckingForUpdates: false,
    });
  });

  it("sets isCheckingForUpdates when status is checking", () => {
    const status = { status: "checking" as const };
    tester(initialStateValue, setUpdateStatus(status), {
      ...initialStateValue,
      updateStatus: status,
      isCheckingForUpdates: true,
    });
  });

  it("sets isCheckingForUpdates flag", () => {
    tester(initialStateValue, setIsCheckingForUpdates(true), {
      ...initialStateValue,
      isCheckingForUpdates: true,
    });
  });
});
