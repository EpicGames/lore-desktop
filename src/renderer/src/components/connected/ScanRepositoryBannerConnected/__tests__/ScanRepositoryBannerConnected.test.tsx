// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ScanRepositoryBannerConnected } from "../ScanRepositoryBannerConnected";

// Selector values are driven per-test; the component only reads them.
const selectorValues: Record<string, unknown> = {};

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => dispatchMock,
  useAppSelector: (selector: { _key?: string }) =>
    selectorValues[selector._key ?? ""],
}));

// Each selector is replaced by a tagged stub so useAppSelector can look up the
// value this test wants without building a real store.
vi.mock("@renderer/state/selectors/lastLoadedRepositorySelector", () => {
  const tag = (key: string) => Object.assign(() => undefined, { _key: key });
  return {
    currentRepositoryFileCountSelector: tag("fileCount"),
    currentRepositoryIsBigRepoSelector: tag("isBigRepo"),
    currentRepositoryLastScannedAtSelector: tag("lastScannedAt"),
    currentRepositoryScanCommandIdSelector: tag("scanCommandId"),
    currentRepositoryScanScopePathSelector: tag("scanScopePath"),
    currentRepositoryScanStateSelector: tag("scanState"),
    currentRepositoryUnscannedChangesSelector: tag("unscannedChanges"),
    lastLoadedRepositoryIdSelector: tag("repositoryId"),
    lastLoadedRepositoryRepositoryPathSelector: tag("repositoryPath"),
  };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@renderer/state/actions/loreRepositoryScan", () => ({
  loreRepositoryScan: (arg: unknown) => ({ type: "lore/repositoryScan", arg }),
}));

const dispatchMock = vi.fn();
let loreCancelMock: ReturnType<typeof vi.fn>;

function setState(over: Record<string, unknown>) {
  Object.keys(selectorValues).forEach((k) => delete selectorValues[k]);
  Object.assign(
    selectorValues,
    {
      repositoryPath: "/repo",
      repositoryId: "repo-1",
      isBigRepo: true,
      fileCount: 2_000_000,
      scanState: "scanning",
      scanCommandId: "cmd-1",
      lastScannedAt: undefined,
      scanScopePath: undefined,
    },
    over
  );
}

beforeEach(() => {
  dispatchMock.mockReset();
  loreCancelMock = vi.fn();
  (window as unknown as { api: { loreCancel: unknown } }).api = {
    loreCancel: loreCancelMock,
  };
});

describe("ScanRepositoryBannerConnected — Stop", () => {
  // The whole point of holding the id in the store: Stop works on any mount of
  // the banner, including one that never dispatched the scan itself.
  it("cancels the scan by the commandId held in the store", () => {
    setState({ scanState: "scanning", scanCommandId: "cmd-42" });
    render(<ScanRepositoryBannerConnected />);

    fireEvent.click(screen.getByText("filesTree.scanBanner.stop"));

    expect(loreCancelMock).toHaveBeenCalledWith("cmd-42");
    // Cancelling must not dispatch a fresh scan.
    expect(dispatchMock).not.toHaveBeenCalled();
  });

  // A restored "scanning" whose command died with the last session: the button
  // must grey out rather than silently no-op.
  it("disables Stop when there is no commandId to cancel", () => {
    setState({ scanState: "scanning", scanCommandId: undefined });
    render(<ScanRepositoryBannerConnected />);

    const stop = screen
      .getByText("filesTree.scanBanner.stop")
      .closest("button") as HTMLButtonElement;
    expect(stop.disabled).toBe(true);

    fireEvent.click(stop);
    expect(loreCancelMock).not.toHaveBeenCalled();
  });

  it("starts a scan and cancels nothing when not scanning", () => {
    setState({ scanState: "unscanned", scanCommandId: undefined });
    render(<ScanRepositoryBannerConnected />);

    fireEvent.click(screen.getByText("filesTree.scanBanner.scanNow"));

    expect(dispatchMock).toHaveBeenCalledTimes(1);
    expect(loreCancelMock).not.toHaveBeenCalled();
  });
});

describe("ScanRepositoryBannerConnected — unscanned watcher changes", () => {
  it("shows the changes on a scanned repository and scans their folder", () => {
    setState({
      scanState: "scanned",
      scanCommandId: undefined,
      lastScannedAt: Date.now(),
      unscannedChanges: {
        folderPath: "/repo/Content",
        folderRelativePath: "Content",
      },
    });
    render(<ScanRepositoryBannerConnected />);

    expect(
      screen.getByText("filesTree.scanBanner.changesDetectedInFolder")
    ).toBeTruthy();
    fireEvent.click(screen.getByText("filesTree.scanBanner.scanNow"));

    expect(dispatchMock).toHaveBeenCalledWith({
      type: "lore/repositoryScan",
      arg: {
        reason: "user-folder",
        repositoryPath: "/repo",
        repositoryId: "repo-1",
        folderPath: "/repo/Content",
        folderRelativePath: "Content",
        showProgress: true,
      },
    });
  });
});
