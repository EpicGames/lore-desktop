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
  TextField,
} from "@epicgames/eds-react";
import { useAppDispatch } from "@renderer/state/hooks";
import { addAlertBanner } from "@renderer/state/slices/alertBannersSlice";
import {
  getRepositoryEntryKey,
  removeRepository,
  type SliceRepository,
} from "@renderer/state/slices/repositoriesSlice";
import { spacing } from "@renderer/theme/spacing";
import { type CssProps } from "@renderer/theme/styles";
import {
  refusalMessageKey,
  runWithRepositoryAdmission,
} from "@renderer/utils/runWithRepositoryAdmission";
import { useCallback, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { ulid } from "ulid";

import { useUncommittedChangeCount } from "./useUncommittedChangeCount";

const contentStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  gap: spacing(2),
};

// Keep the live region mounted so the swap from checking to count is announced;
// :empty collapses it when it has nothing.
const checkStatusStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  "&:empty": { display: "none" },
};

interface Props {
  repo: SliceRepository | null;
  onClose: () => void;
}

export function DeleteRepositoryDialogConnected({ repo, onClose }: Props) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [input, setInput] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const {
    isChecking,
    count: uncommittedCount,
    tooLargeToCheck,
    cancel: cancelCheck,
  } = useUncommittedChangeCount(
    isDeleting ? null : (repo?.repositoryPath ?? null),
    repo?.id ?? null
  );

  const handleClose = useCallback(() => {
    setInput("");
    onClose();
  }, [onClose]);

  const handleConfirm = useCallback(async () => {
    if (!repo || isDeleting) return;
    // The check's scan holds the repository lock that the delete's own
    // validation read needs, so its cancel has to be sent first.
    cancelCheck();
    setIsDeleting(true);
    let error: string | null = null;
    try {
      const result = await runWithRepositoryAdmission(repo, (key) =>
        window.api.deleteRepository(key)
      );
      if (result.ok) {
        dispatch(removeRepository(getRepositoryEntryKey(repo)));
      } else {
        const messageKey = refusalMessageKey(result.reason);
        error = messageKey && t(messageKey);
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      setIsDeleting(false);
      handleClose();
    }
    if (error) {
      dispatch(
        addAlertBanner({
          id: ulid(),
          status: "critical",
          message: t("repositories.delete.failedToast", {
            repoName: repo.repositoryName,
            error,
          }),
        })
      );
    }
  }, [repo, isDeleting, cancelCheck, dispatch, handleClose, t]);

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open) handleClose();
    },
    [handleClose]
  );

  const isOpen = repo !== null;
  const confirmWord = t("repositories.delete.confirmWord");
  const canDelete = input === confirmWord;

  return (
    <EDSProvider themeClass={highDensityThemeClass}>
      <Modal
        aria-label="delete-repository-dialog"
        isOpen={isOpen}
        width={640}
        onOpenChange={handleOpenChange}
      >
        <ModalHeader
          eyebrow={t("repositories.delete.title", {
            repoName: repo?.repositoryName ?? "",
          })}
          closeLabel="close-delete-dialog"
          close={handleClose}
        />
        <ModalContent>
          <div css={contentStyle}>
            <Text variant="paragraphSM">
              <Trans
                i18nKey="repositories.delete.confirmPrompt"
                values={{ repoName: repo?.repositoryName ?? "" }}
                components={{ b: <b /> }}
              />
              <br />
              <br />
              {t("repositories.delete.typeToConfirm", { word: confirmWord })}
            </Text>
            <div css={checkStatusStyle} role="status" aria-live="polite">
              {isChecking && (
                <Text variant="paragraphSM">
                  {t("repositories.delete.checkingChanges")}
                </Text>
              )}
              {tooLargeToCheck && (
                <Text variant="paragraphSM" color="critical">
                  {t("repositories.delete.tooLargeToCheck")}
                </Text>
              )}
              {uncommittedCount !== null && uncommittedCount > 0 && (
                <Text variant="paragraphSM" color="critical">
                  {t("repositories.delete.uncommittedChanges", {
                    count: uncommittedCount,
                  })}
                </Text>
              )}
            </div>
            <TextField
              label={t("repositories.delete.confirmationLabel")}
              value={input}
              onChange={setInput}
              required
              autoFocus
            />
            <Text variant="paragraphSM" color="critical">
              {t("repositories.delete.warning")}
            </Text>
          </div>
        </ModalContent>
        <ModalFooter
          closeButton={
            <Button variant="solid" onClick={handleClose}>
              {t("cancel")}
            </Button>
          }
          submitButton={
            <Button
              variant="critical"
              onClick={handleConfirm}
              disabled={!canDelete || isDeleting}
            >
              {t("repositories.delete.submit")}
            </Button>
          }
        />
      </Modal>
    </EDSProvider>
  );
}
