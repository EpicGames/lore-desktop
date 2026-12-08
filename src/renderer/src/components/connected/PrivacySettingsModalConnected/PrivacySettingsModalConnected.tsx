// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Button,
  EDSProvider,
  highDensityThemeClass,
  Link,
  Modal,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Switch,
  Text,
} from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  closePrivacySettings,
  consentChosen,
} from "@renderer/state/slices/observabilitySlice";
import { spacing } from "@renderer/theme/spacing";
import { type CssProps } from "@renderer/theme/styles";
import config from "@shared/config";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

const contentStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  gap: spacing(2),
};

export const PrivacySettingsModalConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const open = useAppSelector(
    (state) => state.observability.remote && state.observability.privacyOpen
  );
  const sharing = useAppSelector(
    (state) => state.observability.choice === "granted"
  );
  const saveFailed = useAppSelector(
    (state) => state.observability.consentSaveFailed
  );

  const handleClose = useCallback(() => {
    dispatch(closePrivacySettings());
  }, [dispatch]);

  const handleOpenChange = useCallback(
    (isOpen: boolean) => {
      if (!isOpen) handleClose();
    },
    [handleClose]
  );

  const handleShareChange = useCallback(
    (checked: boolean) => {
      dispatch(consentChosen(checked ? "granted" : "denied"));
    },
    [dispatch]
  );

  const handleOpenDataList = useCallback(() => {
    window.open(config.urls.diagnosticsData, "_blank");
  }, []);

  if (!open) return null;

  return (
    <EDSProvider themeClass={highDensityThemeClass}>
      <Modal
        aria-label={t("observability.privacy.title")}
        isOpen={open}
        width={640}
        onOpenChange={handleOpenChange}
      >
        <ModalHeader
          eyebrow={t("observability.privacy.title")}
          closeLabel={t("observability.aria.closePrivacy")}
          close={handleClose}
        />
        <ModalContent>
          <div css={contentStyle}>
            <Switch
              checked={sharing}
              onChange={handleShareChange}
              label={t("observability.privacy.shareSwitch")}
            />
            {saveFailed ? (
              <div role="alert">
                <Text variant="uiSM" color="critical">
                  {t("observability.privacy.saveFailed")}
                </Text>
              </div>
            ) : null}
            <Link onClick={handleOpenDataList}>
              {t("observability.whatIsCollected")}
            </Link>
          </div>
        </ModalContent>
        <ModalFooter
          closeButton={
            <Button variant="solid" onClick={handleClose}>
              {t("close")}
            </Button>
          }
        />
      </Modal>
    </EDSProvider>
  );
};
