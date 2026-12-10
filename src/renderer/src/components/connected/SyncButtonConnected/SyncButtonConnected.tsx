// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  ArrowsRotateRightIcon,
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
import { RepositoryViewModalConnected } from "@renderer/components/connected/RepositoryViewModalConnected";
import { openOperation } from "@renderer/observability/operation";
import { toOperationRef } from "@renderer/observability/operationRefs";
import {
  confirmationDialog,
  ConfirmationDialogResponse,
} from "@renderer/state/actions/confirmationDialog";
import { loreRevisionSync } from "@renderer/state/actions/loreRevisionSync";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { lastLoadedRepositoryHasConflictsSelector } from "@renderer/state/selectors/lastLoadedRepositoryHasConflictsSelector";
import {
  currentRepositoryIsScanInProgressSelector,
  lastLoadedRepositoryIdSelector,
  lastLoadedRepositoryIsLocalOnlySelector,
  lastLoadedRepositoryRepositoryPathSelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { isCancellation } from "@renderer/utils/awaitLoreInvoke";
import { useCallback, useState } from "react";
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

export const SyncButtonConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);
  const repositoryPath = useAppSelector(
    lastLoadedRepositoryRepositoryPathSelector
  );
  const hasUnresolvedConflicts = useAppSelector(
    lastLoadedRepositoryHasConflictsSelector
  );
  const isSyncing = useAppSelector((state) => state.revisions.isSyncing);
  const isScanInProgress = useAppSelector(
    currentRepositoryIsScanInProgressSelector
  );
  // Local-only repos have no remote — nothing to sync against.
  const isLocalOnly =
    useAppSelector(lastLoadedRepositoryIsLocalOnlySelector) ?? false;

  // Local-only repos reach the switch dialog via ViewPillConnected instead —
  // this dropdown is a dead end there (disabled along with the rest of it).
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const handleCloseViewModal = useCallback(() => {
    setIsViewModalOpen(false);
  }, []);

  const handleSync = useCallback(
    async ({ force = false } = {}) => {
      if (force) {
        const dialogResult = await dispatch(
          confirmationDialog({
            title: t("forceSync"),
            content: (
              <div>
                <Text variant="paragraphMD">
                  <Trans
                    i18nKey="forceSync.dialog.text"
                    t={t}
                    components={{
                      strong: <strong></strong>,
                    }}
                  />
                </Text>
              </div>
            ),
            confirmButtonText: t("forceSync"),
            confirmButtonVariant: "critical",
          })
        ).unwrap();

        if (dialogResult.response === ConfirmationDialogResponse.CONFIRM) {
          if (repositoryId && repositoryPath) {
            const operation = openOperation("sync", "user");
            try {
              await dispatch(
                loreRevisionSync({
                  repositoryPath,
                  repositoryId,
                  force,
                  showProgress: true,
                  operation: toOperationRef(operation),
                })
              ).unwrap();
              operation.settle("ok");
            } catch (error) {
              operation.settle(isCancellation(error) ? "cancelled" : "error");
              console.error((error as Error).message ?? String(error));
            }
          }
        }
      } else {
        if (repositoryId && repositoryPath) {
          const operation = openOperation("sync", "user");
          try {
            await dispatch(
              loreRevisionSync({
                repositoryPath,
                repositoryId,
                force: false,
                showProgress: true,
                operation: toOperationRef(operation),
              })
            ).unwrap();
            operation.settle("ok");
          } catch (error) {
            operation.settle(isCancellation(error) ? "cancelled" : "error");
            console.error((error as Error).message ?? String(error));
          }
        }
      }
    },
    [dispatch, repositoryId, repositoryPath, t]
  );

  // Scan-in-progress takes precedence over conflicts — sync would race with
  // the in-flight scan and act on an incomplete working-tree picture.
  const tooltipLabel = isScanInProgress
    ? t("scanInProgress.button.tooltip")
    : t("conflicts.button.tooltip");
  const tooltipDisabled = !isScanInProgress && !hasUnresolvedConflicts;
  const isBlocked = isScanInProgress || hasUnresolvedConflicts;

  return (
    <>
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
                <ArrowsRotateRightIcon size={16} />
              )
            }
            size="sm"
            disabled={isSyncing || isLocalOnly || isScanInProgress}
            onClick={() => handleSync()}
          >
            {t("sync")}
          </Button>
          <EDSProvider themeClass={highDensityThemeClass}>
            <Menu
              disabled={isSyncing || isLocalOnly || isScanInProgress}
              css={dropdownStyle}
              trigger={
                <Button
                  aria-label="sync-button-menu-trigger"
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
                <MenuItem onAction={() => handleSync({ force: true })}>
                  {t("forceSync")}
                </MenuItem>
                <MenuItem onAction={() => setIsViewModalOpen(true)}>
                  {t("viewPill.editView")}
                </MenuItem>
              </MenuSection>
            </Menu>
          </EDSProvider>
        </div>
      </Tooltip>
      <RepositoryViewModalConnected
        isOpen={isViewModalOpen}
        onClose={handleCloseViewModal}
      />
    </>
  );
};
