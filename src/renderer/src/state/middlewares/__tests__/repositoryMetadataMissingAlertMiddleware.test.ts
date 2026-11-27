// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

import { lastLoadedRepositorySelector } from "../../selectors/lastLoadedRepositorySelector";
import {
  REPOSITORY_METADATA_MISSING_ALERT_ID,
  repositoryMetadataMissingAlertMiddleware,
} from "../repositoryMetadataMissingAlertMiddleware";

import type { SliceRepository } from "../../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../../store";
import type { MiddlewareAPI } from "@reduxjs/toolkit";

vi.mock("../../selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositorySelector: vi.fn(),
}));

vi.mock("../../actions/loreLoadRepository", () => ({
  loreLoadRepository: {
    fulfilled: {
      match: (action: { type?: string }) =>
        action?.type === "lore/loadRepository/fulfilled",
    },
  },
}));

const repo = { id: "repo-1", repositoryPath: "/repo" } as SliceRepository;

const fulfilled = (arg: { activate?: boolean }) => ({
  type: "lore/loadRepository/fulfilled",
  meta: { requestId: "r", arg: { path: "/repo", ...arg } },
});

function install(alertIds: string[] = []) {
  const listeners: { missing?: () => void; metaChange?: () => void } = {};
  (window as unknown as { api: unknown }).api = {
    onRepositoryMetadataMissing: (cb: () => void) => {
      listeners.missing = cb;
    },
    onRepositoryMetaChange: (cb: () => void) => {
      listeners.metaChange = cb;
    },
  };
  const dispatch = vi.fn();
  const storeApi = {
    getState: () =>
      ({
        alertBanners: { alerts: alertIds.map((id) => ({ id })) },
      }) as unknown as RootState,
    dispatch,
  } as unknown as MiddlewareAPI<AppDispatch, RootState>;
  const next = vi.fn((action: unknown) => action);
  const invoke = repositoryMetadataMissingAlertMiddleware(storeApi)(next);
  return { listeners, dispatch, invoke };
}

const removeBanner = {
  type: "alertBannersSlice/removeAlertBanner",
  payload: REPOSITORY_METADATA_MISSING_ALERT_ID,
};

describe("repositoryMetadataMissingAlertMiddleware", () => {
  beforeEach(() => {
    vi.mocked(lastLoadedRepositorySelector).mockReturnValue(repo);
  });

  it("shows a critical banner when the metadata folder goes missing", () => {
    const { listeners, dispatch } = install();
    listeners.missing!();

    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "alertBannersSlice/addAlertBanner",
        payload: expect.objectContaining({
          id: REPOSITORY_METADATA_MISSING_ALERT_ID,
          status: "critical",
        }),
      })
    );
  });

  it("stays quiet when no repository is loaded", () => {
    vi.mocked(lastLoadedRepositorySelector).mockReturnValue(undefined);
    const { listeners, dispatch } = install();
    listeners.missing!();

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("clears the banner once the folder is back", () => {
    const { listeners, dispatch } = install([
      REPOSITORY_METADATA_MISSING_ALERT_ID,
    ]);
    listeners.metaChange!();

    expect(dispatch).toHaveBeenCalledWith(removeBanner);
  });

  it("does not dispatch on a metadata change with no banner showing", () => {
    const { listeners, dispatch } = install();
    listeners.metaChange!();

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("clears the banner when a repository load activates", () => {
    const { invoke, dispatch } = install([
      REPOSITORY_METADATA_MISSING_ALERT_ID,
    ]);
    invoke(fulfilled({}));

    expect(dispatch).toHaveBeenCalledWith(removeBanner);
  });

  it("keeps the banner for a non-activating load", () => {
    const { invoke, dispatch } = install([
      REPOSITORY_METADATA_MISSING_ALERT_ID,
    ]);
    invoke(fulfilled({ activate: false }));

    expect(dispatch).not.toHaveBeenCalled();
  });
});
