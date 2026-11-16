// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Real store, real reducer, real translations. The unit tests mock all three, so
// only this catches an unregistered middleware, a `background` flag that never
// reaches the matcher, or a translation key that resolves to itself.
//
// @vitest-environment jsdom

import { configureStore } from "@reduxjs/toolkit";
import i18nInstance from "@renderer/utils/i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { loreBranchList } from "../../actions/loreBranchList";
import { loreLoadRepository } from "../../actions/loreLoadRepository";
import { lastLoadedRepositorySelector } from "../../selectors/lastLoadedRepositorySelector";
import alertBannersReducer from "../../slices/alertBannersSlice";
import {
  BACKGROUND_FAILURE_ALERT_ID,
  backgroundFailureMiddleware,
} from "../backgroundFailureMiddleware";

import type { SliceRepository } from "../../slices/repositoriesSlice";

vi.mock("../../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
}));

const makeStore = () =>
  configureStore({
    reducer: { alertBanners: alertBannersReducer },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware().concat(backgroundFailureMiddleware),
  });

// The shape RTK produces for a rejected thunk, built from the real action
// creators so a renamed thunk type breaks this test.
const rejectedBackground = (
  thunkType: string,
  arg: Record<string, unknown>
) => ({
  type: `${thunkType}/rejected`,
  meta: { requestId: "req", arg, aborted: false, condition: false },
  error: { message: "Disconnected from server" },
  payload: undefined,
});

beforeEach(() => {
  vi.mocked(lastLoadedRepositorySelector).mockReturnValue({
    repositoryPath: "/repo",
    isLocalOnly: false,
  } as unknown as SliceRepository);
  vi.useFakeTimers();
  vi.setSystemTime(0);
});

describe("background failure warning (wired)", () => {
  it("puts a translated banner in real store state after two failed rounds", () => {
    const store = makeStore();

    store.dispatch(
      rejectedBackground(loreLoadRepository.typePrefix, {
        path: "/repo",
        background: true,
      })
    );
    vi.setSystemTime(60_000);
    store.dispatch(
      rejectedBackground(loreBranchList.typePrefix, {
        repositoryId: "repo-1",
        path: "/repo",
        background: true,
      })
    );

    const { alerts } = store.getState().alertBanners;
    expect(alerts).toHaveLength(1);
    expect(alerts[0].id).toBe(BACKGROUND_FAILURE_ALERT_ID);
    expect(alerts[0].status).toBe("warning");
    // A missing key makes i18next echo the key back — assert real copy.
    expect(alerts[0].message).not.toBe("backgroundRefresh.banner.stale");
    expect(alerts[0].message).toBe(
      i18nInstance.t("backgroundRefresh.banner.stale")
    );
    expect(String(alerts[0].message)).toContain("stale");
  });

  it("leaves no banner when the failures were user-initiated", () => {
    const store = makeStore();

    store.dispatch(
      rejectedBackground(loreLoadRepository.typePrefix, { path: "/repo" })
    );
    vi.setSystemTime(60_000);
    store.dispatch(
      rejectedBackground(loreBranchList.typePrefix, {
        repositoryId: "repo-1",
        path: "/repo",
      })
    );

    expect(store.getState().alertBanners.alerts).toHaveLength(0);
  });
});
