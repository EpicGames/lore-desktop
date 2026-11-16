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
  Text,
} from "@epicgames/eds-react";

import { useBranchExplorerTranslation } from "../i18n";

import type { JSX } from "react";

export interface RestoreBranchDialogProps {
  readonly branchName: string | null;
  // A live branch already uses the name, so switching by name after a restore
  // would land on that branch instead; the dialog only explains and closes.
  readonly nameTaken: boolean;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}

export function RestoreBranchDialog({
  branchName,
  nameTaken,
  onConfirm,
  onClose,
}: RestoreBranchDialogProps): JSX.Element {
  const { t } = useBranchExplorerTranslation();
  const name = branchName ?? "";
  const title = nameTaken
    ? t("restoreBranch.nameTakenTitle")
    : t("restoreBranch.title");

  return (
    // Modals portal outside the plugin's React tree, so they need their own
    // EDS theme context to match the host's high-density dialogs.
    <EDSProvider themeClass={highDensityThemeClass}>
      <Modal
        aria-label={title}
        isOpen={branchName !== null}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        width={480}
      >
        <ModalHeader
          eyebrow={title}
          closeLabel={t("restoreBranch.close")}
          close={onClose}
        />
        <ModalContent>
          <Text variant="paragraphMD">
            {nameTaken
              ? t("restoreBranch.nameTakenBody", { name })
              : t("restoreBranch.body", { name })}
          </Text>
        </ModalContent>
        <ModalFooter
          closeButton={
            <Button variant="solid" onClick={onClose}>
              {nameTaken ? t("restoreBranch.close") : t("restoreBranch.cancel")}
            </Button>
          }
          submitButton={
            nameTaken ? undefined : (
              <Button onClick={onConfirm}>{t("restoreBranch.confirm")}</Button>
            )
          }
        />
      </Modal>
    </EDSProvider>
  );
}
