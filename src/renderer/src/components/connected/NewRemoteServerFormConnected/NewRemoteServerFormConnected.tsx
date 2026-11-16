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
  TextField,
} from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { selectRemoteServers } from "@renderer/state/selectors/remoteServersSelector";
import { addServer } from "@renderer/state/slices/serversSlice";
import { spacing } from "@renderer/theme/spacing";
import { FIELD_LIMITS } from "@renderer/utils/fieldLimits";
import { serverFormResolver } from "@renderer/utils/remoteServerValidation";
import { buildRemoteRepositoriesUrl } from "@renderer/utils/urlHelpers";
import { useCallback } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { push } from "redux-first-history";

import type { CssProps } from "@renderer/theme/styles";
import type { RemoteServerFormSchema } from "@renderer/utils/remoteServerValidation";

const contentStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  gap: spacing(),
};

interface Props {
  onClose: () => void;
}

export const NewRemoteServerFormConnected = ({ onClose }: Props) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const servers = useAppSelector(selectRemoteServers);

  const { control, handleSubmit, reset, setError, watch } =
    useForm<RemoteServerFormSchema>({
      defaultValues: { name: "", url: "" },
      resolver: serverFormResolver,
    });

  const watchName = watch("name");
  const watchUrl = watch("url");

  const handleClose = useCallback(() => {
    reset();
    onClose();
  }, [onClose, reset]);

  const onOpenChange = useCallback(
    (isOpen: boolean) => {
      if (!isOpen) handleClose();
    },
    [handleClose]
  );

  const onSubmit = useCallback(
    ({ name, url }: RemoteServerFormSchema) => {
      const trimmedName = name.trim();
      if (servers.some((s) => s.name === trimmedName)) {
        setError("name", { message: "addRemoteServer.error.nameTaken" });
        return;
      }
      dispatch(addServer({ name: trimmedName, url: url.trim() }));
      dispatch(push(buildRemoteRepositoriesUrl(trimmedName)));
      handleClose();
    },
    [dispatch, handleClose, servers, setError]
  );

  return (
    <EDSProvider themeClass={highDensityThemeClass}>
      <Modal
        aria-label="add-remote-server-dialog"
        isOpen
        width={640}
        onOpenChange={onOpenChange}
      >
        <ModalHeader
          eyebrow={t("addRemoteServer.dialog.title")}
          closeLabel="close-add-remote-server-dialog"
          close={handleClose}
        />
        <ModalContent>
          <form id="add-remote-server-form" onSubmit={handleSubmit(onSubmit)}>
            <div css={contentStyle}>
              <Controller
                name="name"
                control={control}
                render={({ field: { onChange, value }, fieldState }) => (
                  <TextField
                    size="sm"
                    required
                    label={t("addRemoteServer.field.name")}
                    placeholder={t("addRemoteServer.field.name.placeholder")}
                    characterLimit={FIELD_LIMITS.REMOTE_NAME}
                    charactersLeftLabel={t("textField.charactersLeft")}
                    charactersExceededLabel={t("textField.charactersExceeded")}
                    inputProps={{ maxLength: FIELD_LIMITS.REMOTE_NAME }}
                    onChange={onChange}
                    value={value}
                    error={
                      fieldState.error?.message
                        ? t(fieldState.error.message)
                        : undefined
                    }
                  />
                )}
              />
              <Controller
                name="url"
                control={control}
                render={({ field: { onChange, value }, fieldState }) => (
                  <TextField
                    size="sm"
                    required
                    label={t("addRemoteServer.field.url")}
                    placeholder={t("addRemoteServer.field.url.placeholder")}
                    helperText={t("addRemoteServer.field.url.helperText")}
                    onChange={onChange}
                    value={value}
                    error={
                      fieldState.error?.message
                        ? t(fieldState.error.message)
                        : undefined
                    }
                  />
                )}
              />
            </div>
          </form>
        </ModalContent>
        <ModalFooter
          closeButton={
            <Button variant="solid" onClick={handleClose}>
              {t("confirmationDialog.cancel")}
            </Button>
          }
          submitButton={
            <Button
              type="submit"
              form="add-remote-server-form"
              disabled={!watchName || !watchUrl}
            >
              {t("addRemoteServer.button.add")}
            </Button>
          }
        />
      </Modal>
    </EDSProvider>
  );
};
