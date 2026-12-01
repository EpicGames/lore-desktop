// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { configureStore } from "@reduxjs/toolkit";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { filesTreeOpenItem } from "./filesTreeOpenItem";
import alertBannersReducer from "../slices/alertBannersSlice";

const openRepositoryItem = vi.fn();

const makeStore = () =>
  configureStore({ reducer: { alertBanners: alertBannersReducer } });

beforeEach(() => {
  openRepositoryItem.mockReset();
  vi.stubGlobal("window", { api: { openRepositoryItem } });
});

describe("filesTreeOpenItem", () => {
  it("asks main to open the repo-relative path", async () => {
    openRepositoryItem.mockResolvedValue(undefined);
    const store = makeStore();

    await store.dispatch(filesTreeOpenItem({ relativePath: "src/a.txt" }));

    expect(openRepositoryItem).toHaveBeenCalledExactlyOnceWith("src/a.txt");
    expect(JSON.stringify(store.getState().alertBanners)).not.toContain(
      "open-item-error"
    );
  });

  it("shows a warning banner when opening fails", async () => {
    openRepositoryItem.mockRejectedValue(new Error("no handler"));
    const store = makeStore();

    await store.dispatch(filesTreeOpenItem({ relativePath: "src/a.txt" }));

    expect(JSON.stringify(store.getState().alertBanners)).toContain(
      "open-item-error"
    );
  });
});
