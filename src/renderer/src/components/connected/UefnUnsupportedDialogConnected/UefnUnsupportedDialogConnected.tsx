// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Button,
  EDSProvider,
  ExclamationTriangleFilledIcon,
  highDensityThemeClass,
  Modal,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Text,
} from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { closeUefnDialog } from "@renderer/state/slices/uefnDialogSlice";
import { spacing } from "@renderer/theme/spacing";
import { type CssProps } from "@renderer/theme/styles";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

const contentStyle: CssProps = {
  display: "flex",
  alignItems: "flex-start",
  gap: spacing(2),
};

export const UefnUnsupportedDialogConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const open = useAppSelector((state) => state.uefnDialog.open);

  const handleClose = useCallback(() => {
    dispatch(closeUefnDialog());
  }, [dispatch]);

  const handleOpenChange = useCallback(
    (isOpen: boolean) => {
      if (!isOpen) handleClose();
    },
    [handleClose]
  );

  return (
    <EDSProvider themeClass={highDensityThemeClass}>
      <Modal
        aria-label="uefn-unsupported-dialog"
        isOpen={open}
        width={640}
        onOpenChange={handleOpenChange}
      >
        <ModalHeader
          eyebrow={t("repositories.uefnUnsupported.title")}
          closeLabel="close-uefn-unsupported-dialog"
          close={handleClose}
        />
        <ModalContent>
          <div css={contentStyle}>
            <ExclamationTriangleFilledIcon color="warning" size={20} />
            <Text variant="paragraphSM">
              {t("repositories.uefnUnsupported.message")}
            </Text>
          </div>
        </ModalContent>
        <ModalFooter
          submitButton={
            <Button variant="cta" onClick={handleClose}>
              {t("ok")}
            </Button>
          }
        />
      </Modal>
    </EDSProvider>
  );
};
