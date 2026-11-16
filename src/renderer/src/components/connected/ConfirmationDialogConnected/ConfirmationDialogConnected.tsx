// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  Button,
  EDSProvider,
  highDensityThemeClass,
  Modal,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  resetConfirmationDialogState,
  setConfirmationDialogState,
} from "@renderer/state/slices/confirmationDialogSlice";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { Variant } from "@epicgames/eds-react/dist/Button/Button.css";
import type { ReactNode } from "react";

export interface IConfirmationDialogConnectedProps {
  open: boolean;
  content?: ReactNode;
  title?: string;
  onCancel?: () => void;
  onConfirm?: () => void;
  confirmButtonText?: string;
  confirmButtonVariant?: Variant;
  isLoading?: boolean;
}
export const ConfirmationDialogConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const {
    open,
    title,
    content,
    onCancel = () => {},
    onConfirm = () => {},
    confirmButtonText,
    confirmButtonVariant,
    isLoading,
  } = useAppSelector((state) => state.confirmationDialog);

  const onCancelClick = useCallback(() => {
    dispatch(setConfirmationDialogState({ open: false }));
    onCancel();
  }, [dispatch, onCancel]);

  const onConfirmClick = useCallback(() => {
    dispatch(setConfirmationDialogState({ open: false }));
    onConfirm();
  }, [dispatch, onConfirm]);

  const handleOnOpenChange = useCallback(
    (isOpen: boolean) => {
      if (!isOpen) {
        // Dismissing by click-away, Escape, or the close button must resolve
        // the dialog promise (as cancel); otherwise the awaiting caller hangs
        // and leaves its UI state stuck (e.g. a mutating-branch guard).
        onCancel();
        dispatch(resetConfirmationDialogState());
      } else {
        dispatch(setConfirmationDialogState({ open: isOpen }));
      }
    },
    [dispatch, onCancel]
  );

  const handleClose = useCallback(() => {
    handleOnOpenChange(false);
  }, [handleOnOpenChange]);

  return (
    <EDSProvider themeClass={highDensityThemeClass}>
      <Modal
        aria-label="confirmation-dialog"
        isOpen={open}
        width={640}
        onOpenChange={handleOnOpenChange}
      >
        <ModalHeader
          eyebrow={title}
          closeLabel="close-confirmation-dialog"
          close={handleClose}
        />
        <ModalContent>{content}</ModalContent>
        <ModalFooter
          closeButton={
            <Button variant="solid" onClick={onCancelClick}>
              {t("confirmationDialog.cancel")}
            </Button>
          }
          submitButton={
            <Button
              variant={confirmButtonVariant ?? "cta"}
              onClick={onConfirmClick}
              disabled={isLoading}
            >
              {confirmButtonText ?? t("confirmationDialog.confirm")}
            </Button>
          }
        />
      </Modal>
    </EDSProvider>
  );
};
