// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button, FunnelIcon, Tag, Text, themeVars } from "@epicgames/eds-react";
import { RepositoryViewModalConnected } from "@renderer/components/connected/RepositoryViewModalConnected";
import { Popover } from "@renderer/components/Popover";
import { useAppSelector } from "@renderer/state/hooks";
import {
  lastLoadedRepositoryHasActiveViewSelector,
  lastLoadedRepositoryIsLocalOnlySelector,
} from "@renderer/state/selectors/lastLoadedRepositorySelector";
import { spacing } from "@renderer/theme/spacing";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";

const popoverWrapperStyle: CssProps = {
  display: "flex",
};

const popoverContentStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  gap: spacing(2),
  width: "max-content",
  maxWidth: "320px",
};

const editButtonStyle: CssProps = {
  alignSelf: "flex-start",
};

const listStyle: CssProps = {
  margin: 0,
  paddingLeft: themeVars.size.dimension[16],
  display: "flex",
  flexDirection: "column",
  gap: spacing(1),
};

export const ViewPillConnected = () => {
  const { t } = useTranslation();
  const hasActiveView = useAppSelector(
    lastLoadedRepositoryHasActiveViewSelector
  );
  // Local-only repos have no remote, so Sync's dropdown (SyncButtonConnected)
  // is disabled — this is their only path to the dialog; repos with a
  // remote use the dropdown instead.
  const isLocalOnly =
    useAppSelector(lastLoadedRepositoryIsLocalOnlySelector) ?? false;
  const [isOpen, setIsOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);

  const handleEditView = useCallback(() => {
    setIsOpen(false);
    setIsViewModalOpen(true);
  }, []);

  const handleCloseViewModal = useCallback(() => {
    setIsViewModalOpen(false);
  }, []);

  // Remote repo, no view yet: the dropdown already covers this.
  if (!hasActiveView && !isLocalOnly) return null;

  // Nothing to explain yet, so skip the Tag/Popover and go straight to
  // the dialog.
  if (!hasActiveView) {
    return (
      <>
        <Button
          variant="solid"
          size="sm"
          icon={<FunnelIcon size={16} />}
          onClick={() => setIsViewModalOpen(true)}
        >
          {t("viewPill.editView")}
        </Button>
        <RepositoryViewModalConnected
          isOpen={isViewModalOpen}
          onClose={handleCloseViewModal}
        />
      </>
    );
  }

  const label = t("viewPill.customView");

  return (
    <>
      <Popover
        open={isOpen}
        verticalOffset={4}
        onOpenChange={setIsOpen}
        wrapperCss={popoverWrapperStyle}
        trigger={
          <Tag
            as="button"
            interactive
            size="md"
            color="blue"
            icon={<FunnelIcon size={14} />}
            label={label}
            aria-label={t("viewPill.ariaLabel", { label })}
          />
        }
      >
        <div css={popoverContentStyle}>
          <Text variant="uiMDBold">
            {t("viewPill.popoverTitle", { label })}
          </Text>
          <Text variant="paragraphSM">{t("viewPill.explanation")}</Text>
          <ul css={listStyle}>
            <li>
              <Text variant="paragraphSM">{t("viewPill.notAChange")}</Text>
            </li>
            <li>
              <Text variant="paragraphSM">{t("viewPill.cannotStage")}</Text>
            </li>
            <li>
              <Text variant="paragraphSM">{t("viewPill.notLocked")}</Text>
            </li>
          </ul>
          <Button
            variant="solid"
            size="md"
            css={editButtonStyle}
            onClick={handleEditView}
          >
            {t("viewPill.editView")}
          </Button>
        </div>
      </Popover>
      <RepositoryViewModalConnected
        isOpen={isViewModalOpen}
        onClose={handleCloseViewModal}
      />
    </>
  );
};
