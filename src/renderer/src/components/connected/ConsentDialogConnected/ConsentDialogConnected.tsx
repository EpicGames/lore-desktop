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
  Text,
} from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { consentChosen } from "@renderer/state/slices/observabilitySlice";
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

export const ConsentDialogConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const open = useAppSelector(
    (state) =>
      state.observability.remote && state.observability.consentDialogOpen
  );

  const handleDeny = useCallback(() => {
    dispatch(consentChosen("denied"));
  }, [dispatch]);

  const handleGrant = useCallback(() => {
    dispatch(consentChosen("granted"));
  }, [dispatch]);

  // Dismissing is a choice too: closing without answering means "don't share".
  const handleOpenChange = useCallback(
    (isOpen: boolean) => {
      if (!isOpen) handleDeny();
    },
    [handleDeny]
  );

  const handleOpenDataList = useCallback(() => {
    window.open(config.urls.diagnosticsData, "_blank");
  }, []);

  if (!open) return null;

  // Both buttons share one variant and neither autofocuses, so no answer is
  // presented as the default.
  return (
    <EDSProvider themeClass={highDensityThemeClass}>
      <Modal
        aria-label={t("observability.consent.title")}
        isOpen={open}
        width={640}
        onOpenChange={handleOpenChange}
      >
        <ModalHeader
          eyebrow={t("observability.consent.title")}
          closeLabel={t("observability.aria.closeConsent")}
          close={handleDeny}
        />
        <ModalContent>
          <div css={contentStyle}>
            <Text variant="paragraphSM">
              {t("observability.consent.message")}
            </Text>
            <Link onClick={handleOpenDataList}>
              {t("observability.whatIsCollected")}
            </Link>
          </div>
        </ModalContent>
        <ModalFooter
          closeButton={
            <Button variant="solid" onClick={handleDeny}>
              {t("observability.consent.deny")}
            </Button>
          }
          submitButton={
            <Button variant="solid" onClick={handleGrant}>
              {t("observability.consent.grant")}
            </Button>
          }
        />
      </Modal>
    </EDSProvider>
  );
};
