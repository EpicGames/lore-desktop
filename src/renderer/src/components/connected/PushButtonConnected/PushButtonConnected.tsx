// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  ArrowUpIcon,
  ArrowUpLeftArrowDownRightCollideIcon,
  Button,
  ChevronDownIcon,
  EDSProvider,
  highDensityThemeClass,
  Menu,
  MenuItem,
  MenuSection,
  Text,
  themeVars,
  Tooltip,
} from "@epicgames/eds-react";
import {
  confirmationDialog,
  ConfirmationDialogResponse,
} from "@renderer/state/actions/confirmationDialog";
import { loreBranchPush } from "@renderer/state/actions/loreBranchPush";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryHasConflictsSelector } from "@renderer/state/selectors/lastLoadedRepositoryHasConflictsSelector";
import {
  currentRepositoryIsScanInProgressSelector,
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryIsLocalOnlySelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { useCallback, useMemo } from "react";
import { Trans, useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";

const containerStyle: CssProps = {
  display: "flex",
};

const buttonStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  borderTopRightRadius: 0,
  borderBottomRightRadius: 0,
};

const disabledButtonStyle: CssProps = {
  backgroundColor: themeVars.color.foreground.warning,
  pointerEvents: "none",
};

const dropdownTriggerStyle: CssProps = {
  borderTopLeftRadius: 0,
  borderBottomLeftRadius: 0,
  borderLeft: `1px solid ${themeVars.color.foreground.inverse}`,
};

const dropdownStyle: CssProps = {
  minWidth: "200px",
};

export const PushButtonConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const repositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );
  const hasUnresolvedConflicts = useAppSelector(
    lastLoadedRepositoryHasConflictsSelector
  );
  const isPushing = useAppSelector((state) => state.branches.isPushingBranch);
  const isScanInProgress = useAppSelector(
    currentRepositoryIsScanInProgressSelector
  );
  // Local-only repos have no remote — nothing to push to.
  const isLocalOnly =
    useAppSelector(lastLoadedRepositoryIsLocalOnlySelector) ?? false;

  const handlePush = useCallback(
    ({ force = false } = {}) =>
      async () => {
        if (force) {
          const dialogResult = await dispatch(
            confirmationDialog({
              title: t("forcePush"),
              content: (
                <div>
                  <Text variant="paragraphMD">
                    <Trans
                      i18nKey="forcePush.dialog.text"
                      t={t}
                      components={{
                        strong: <strong></strong>,
                      }}
                    />
                  </Text>
                </div>
              ),
              confirmButtonText: t("forcePush"),
              confirmButtonVariant: "critical",
            })
          ).unwrap();
          if (dialogResult.response === ConfirmationDialogResponse.CONFIRM) {
            if (repositoryId && repositoryPath) {
              try {
                await dispatch(
                  loreBranchPush({
                    repositoryId,
                    repositoryPath,
                    force,
                    showProgress: true,
                  })
                ).unwrap();
              } catch (error) {
                console.error((error as Error).message ?? String(error));
              }
            }
          }
        } else {
          if (repositoryId && repositoryPath) {
            try {
              await dispatch(
                loreBranchPush({
                  repositoryId,
                  repositoryPath,
                  force: false,
                  showProgress: true,
                })
              ).unwrap();
            } catch (error) {
              console.error((error as Error).message ?? String(error));
            }
          }
        }
      },
    [dispatch, repositoryId, repositoryPath, t]
  );

  const handleDefaultPush = useMemo(() => handlePush(), [handlePush]);

  const handlePushForced = useMemo(
    () => handlePush({ force: true }),
    [handlePush]
  );

  // Scan-in-progress takes precedence over the conflicts tooltip — the
  // working-tree picture (and conflict state) is incomplete until the scan
  // completes.
  const tooltipLabel = isScanInProgress
    ? t("scanInProgress.button.tooltip")
    : t("conflicts.button.tooltip");
  const tooltipDisabled = !isScanInProgress && !hasUnresolvedConflicts;
  const isBlocked = isScanInProgress || hasUnresolvedConflicts;

  return (
    <Tooltip label={tooltipLabel} disabled={tooltipDisabled}>
      <div
        css={containerStyle}
        style={{ cursor: isBlocked ? "not-allowed" : "auto" }}
      >
        <Button
          css={[buttonStyle, isBlocked ? disabledButtonStyle : undefined]}
          icon={
            hasUnresolvedConflicts ? (
              <ArrowUpLeftArrowDownRightCollideIcon size={16} />
            ) : (
              <ArrowUpIcon size={16} />
            )
          }
          size="sm"
          disabled={isPushing || isLocalOnly || isScanInProgress}
          onClick={handleDefaultPush}
        >
          {t("push")}
        </Button>
        <EDSProvider themeClass={highDensityThemeClass}>
          <Menu
            disabled={isPushing || isLocalOnly || isScanInProgress}
            css={dropdownStyle}
            trigger={
              <Button
                aria-label="push-button-menu-trigger"
                icon={<ChevronDownIcon />}
                size="sm"
                css={[
                  dropdownTriggerStyle,
                  isBlocked ? disabledButtonStyle : undefined,
                ]}
              />
            }
          >
            <MenuSection>
              <MenuItem onAction={handlePushForced}>{t("forcePush")}</MenuItem>
            </MenuSection>
          </Menu>
        </EDSProvider>
      </div>
    </Tooltip>
  );
};
