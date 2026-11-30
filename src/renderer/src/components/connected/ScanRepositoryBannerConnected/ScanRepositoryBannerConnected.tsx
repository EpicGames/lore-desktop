// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Button,
  InfoCircleFilledIcon,
  ProgressIndicator,
  Text,
  themeVars,
} from "@epicgames/eds-react";
import { loreRepositoryScan } from "@renderer/state/actions/loreRepositoryScan";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  currentRepositoryFileCountSelector,
  currentRepositoryIsBigRepoSelector,
  currentRepositoryLastScannedAtSelector,
  currentRepositoryScanCommandIdSelector,
  currentRepositoryScanScopePathSelector,
  currentRepositoryScanStateSelector,
  currentRepositoryUnscannedChangesSelector,
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import { getFormattedDate } from "@renderer/utils/getFormattedDate";
import { SCAN_STALE_THRESHOLD_MS } from "@shared/scan";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";

const containerStyle: CssProps = {
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "space-between",
  gap: spacing(2),
  // contentHeader slot: natural height, no shrink.
  flexShrink: 0,
  padding: spacing(2, 3),
  background: themeVars.color.background.elevated.medium,
};

const messageStyle: CssProps = {
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  gap: spacing(2),
  minWidth: 0,
};

// The "i" cutout in the filled badge is transparent, so colour matches the
// surrounding text and the badge centre shows the banner background.
const iconStyle: CssProps = {
  flexShrink: 0,
  color: themeVars.color.foreground.primary,
};

// ProgressIndicator has no size prop; size is controlled via css.
const spinnerStyle: CssProps = {
  flexShrink: 0,
  width: "20px",
  height: "20px",
};

// Inline <span>, not a nested <Text>, to keep valid <p>-in-<p> nesting.
const lastScanTextStyle: CssProps = {
  color: themeVars.color.foreground.secondary,
};

// Leaf folder name from a repo-relative path (avoids leaking full path).
const folderLeaf = (path: string | undefined): string => {
  if (!path) return "";
  const trimmed = path.replace(/\/+$/, "");
  const idx = trimmed.lastIndexOf("/");
  return idx === -1 ? trimmed : trimmed.slice(idx + 1);
};

export const ScanRepositoryBannerConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();

  const isBigRepo = useAppSelector(currentRepositoryIsBigRepoSelector);
  const fileCount = useAppSelector(currentRepositoryFileCountSelector);

  const repositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const scanState = useAppSelector(currentRepositoryScanStateSelector);
  const lastScannedAt = useAppSelector(currentRepositoryLastScannedAtSelector);
  const scanScopePath = useAppSelector(currentRepositoryScanScopePathSelector);
  const scanCommandId = useAppSelector(currentRepositoryScanCommandIdSelector);
  const unscannedChanges = useAppSelector(
    currentRepositoryUnscannedChangesSelector
  );

  const handleScan = useCallback(() => {
    if (!repositoryPath || !repositoryId) {
      return;
    }
    void dispatch(
      loreRepositoryScan({
        reason: "user",
        repositoryPath,
        repositoryId,
        showProgress: true,
      })
    );
  }, [dispatch, repositoryPath, repositoryId]);

  const handleScanChanges = useCallback(() => {
    if (!repositoryPath || !repositoryId || !unscannedChanges) return;
    const { folderPath, folderRelativePath } = unscannedChanges;
    void dispatch(
      loreRepositoryScan({
        reason: folderRelativePath ? "user-folder" : "user",
        repositoryPath,
        repositoryId,
        ...(folderRelativePath ? { folderPath, folderRelativePath } : {}),
        showProgress: true,
      })
    );
  }, [dispatch, repositoryPath, repositoryId, unscannedChanges]);

  // Cancel by store commandId, not a local thunk handle: the banner unmounts on
  // navigation and scans start elsewhere too. Killing the worker fails the
  // invoke, which rejects the thunk and settles scanState.
  const handleStop = useCallback(() => {
    if (!scanCommandId) return;
    window.api.loreCancel(scanCommandId);
  }, [scanCommandId]);

  // Known small repo (count resolved, at/under threshold). These auto-scan on
  // load, so the scan/up-to-date banner is meaningless for them — suppressed in
  // the scanning and scanned branches below. The counting phase still renders
  // for everyone (it runs before fileCount is known), so the user always sees
  // the repo being sized on first open.
  const isKnownSmallRepo = fileCount !== undefined && !isBigRepo;

  // Size unknown: "checking size" + spinner, no button. Always shown while a
  // count is in flight, regardless of any previously-persisted fileCount.
  if (scanState === "counting") {
    return (
      <div css={containerStyle}>
        <div css={messageStyle}>
          <div css={iconStyle}>
            <InfoCircleFilledIcon />
          </div>
          <Text variant="paragraphSM" color="primary">
            {t("filesTree.scanBanner.checkingSize")}
          </Text>
        </div>
        <ProgressIndicator
          variant="circular"
          aria-label={t("filesTree.scanBanner.checkingSize")}
          css={spinnerStyle}
        />
      </div>
    );
  }

  // Folder-scoped scan in flight: spinner only, no button.
  if (scanState === "scanning-folder") {
    const folderName = folderLeaf(scanScopePath);
    const folderMessage = folderName
      ? t("filesTree.scanBanner.scanningFolder", { folder: folderName })
      : t("filesTree.scanBanner.scanningFolderUnknown");
    return (
      <div css={containerStyle}>
        <div css={messageStyle}>
          <div css={iconStyle}>
            <InfoCircleFilledIcon />
          </div>
          <Text variant="paragraphSM" color="primary">
            {folderMessage}
          </Text>
        </div>
        <ProgressIndicator
          variant="circular"
          aria-label={folderMessage}
          css={spinnerStyle}
        />
      </div>
    );
  }

  if (unscannedChanges && scanState !== "scanning") {
    const folderName = folderLeaf(unscannedChanges.folderRelativePath);
    return (
      <div css={containerStyle}>
        <div css={messageStyle}>
          <div css={iconStyle}>
            <InfoCircleFilledIcon />
          </div>
          <Text variant="paragraphSM" color="primary">
            {folderName
              ? t("filesTree.scanBanner.changesDetectedInFolder", {
                  folder: folderName,
                })
              : t("filesTree.scanBanner.changesDetected")}
          </Text>
        </div>
        <Button variant="solid" size="md" onClick={handleScanChanges}>
          {t("filesTree.scanBanner.scanNow")}
        </Button>
      </div>
    );
  }

  // Post-scan: "up to date" while fresh, "may be out of date" past the
  // staleness threshold. Small repos auto-scan on every load, so this settled
  // prompt is meaningless for them — hide it entirely.
  if (scanState === "scanned" && isKnownSmallRepo) {
    return null;
  }
  if (scanState === "scanned" && typeof lastScannedAt === "number") {
    const isStale = Date.now() - lastScannedAt >= SCAN_STALE_THRESHOLD_MS;
    const message = isStale
      ? t("filesTree.scanBanner.mayBeOutOfDate")
      : t("filesTree.scanBanner.upToDate");
    const relative = getFormattedDate(lastScannedAt);
    return (
      <div css={containerStyle}>
        <div css={messageStyle}>
          <div css={iconStyle}>
            <InfoCircleFilledIcon />
          </div>
          <Text variant="paragraphSM" color="primary">
            {message}{" "}
            <span css={lastScanTextStyle}>
              {t("filesTree.scanBanner.lastScan", { when: relative })}
            </span>
          </Text>
        </div>
        <Button
          variant={isStale ? "solid" : "outline"}
          size="md"
          onClick={handleScan}
        >
          {t("filesTree.scanBanner.scanNow")}
        </Button>
      </div>
    );
  }

  // Unscanned / full scan in flight: prompt + button. This is the big-repo
  // opt-in path; small repos auto-scan silently, so suppress their in-flight
  // scan banner too (they only ever showed the counting phase above).
  if (scanState !== "unscanned" && scanState !== "scanning") {
    return null;
  }
  if (isKnownSmallRepo) {
    return null;
  }

  const isScanning = scanState === "scanning";

  return (
    <div css={containerStyle}>
      <div css={messageStyle}>
        <div css={iconStyle}>
          <InfoCircleFilledIcon />
        </div>
        <Text variant="paragraphSM" color="primary">
          {isScanning
            ? t("filesTree.scanBanner.scanningMessage")
            : t("filesTree.scanBanner.message")}
        </Text>
      </div>
      <Button
        variant={isScanning ? "outline" : "solid"}
        size="md"
        // Nothing to cancel without an id (a restored "scanning" state whose
        // command died with the last session). Grey out rather than no-op.
        disabled={isScanning && !scanCommandId}
        onClick={isScanning ? handleStop : handleScan}
      >
        {isScanning
          ? t("filesTree.scanBanner.stop")
          : t("filesTree.scanBanner.scanNow")}
      </Button>
    </div>
  );
};
