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
import { updateServer } from "@renderer/state/slices/serversSlice";
import { spacing } from "@renderer/theme/spacing";
import { FIELD_LIMITS } from "@renderer/utils/fieldLimits";
import { serverFormResolver } from "@renderer/utils/remoteServerValidation";
import { buildRemoteRepositoriesUrl } from "@renderer/utils/urlHelpers";
import { useCallback, useEffect } from "react";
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
  serverName: string;
  onClose: () => void;
}

export const ModifyRemoteServerFormConnected = ({
  serverName,
  onClose,
}: Props) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const servers = useAppSelector(selectRemoteServers);
  const server = servers.find((s) => s.name === serverName);

  const { control, handleSubmit, reset, setError, watch } =
    useForm<RemoteServerFormSchema>({
      defaultValues: { name: serverName, url: server?.url ?? "" },
      resolver: serverFormResolver,
    });

  // Re-sync defaults if the server prop changes (e.g. re-opened for a different server)
  useEffect(() => {
    reset({ name: serverName, url: server?.url ?? "" });
  }, [serverName, server?.url, reset]);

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
      if (
        trimmedName !== serverName &&
        servers.some((s) => s.name === trimmedName)
      ) {
        setError("name", {
          message: "modifyRemoteServer.error.nameTaken",
        });
        return;
      }
      dispatch(
        updateServer({
          oldName: serverName,
          name: trimmedName,
          url: url.trim(),
        })
      );
      if (trimmedName !== serverName) {
        dispatch(push(buildRemoteRepositoriesUrl(trimmedName)));
      }
      handleClose();
    },
    [dispatch, handleClose, serverName, servers, setError]
  );

  return (
    <EDSProvider themeClass={highDensityThemeClass}>
      <Modal
        aria-label="modify-remote-server-dialog"
        isOpen
        width={640}
        onOpenChange={onOpenChange}
      >
        <ModalHeader
          eyebrow={t("modifyRemoteServer.dialog.title", { name: serverName })}
          closeLabel="close-modify-remote-server-dialog"
          close={handleClose}
        />
        <ModalContent>
          <form
            id="modify-remote-server-form"
            onSubmit={handleSubmit(onSubmit)}
          >
            <div css={contentStyle}>
              <Controller
                name="name"
                control={control}
                render={({ field: { onChange, value }, fieldState }) => (
                  <TextField
                    size="sm"
                    required
                    label={t("addRemoteServer.field.name")}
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
              form="modify-remote-server-form"
              disabled={!watchName || !watchUrl}
            >
              {t("modifyRemoteServer.button.modify")}
            </Button>
          }
        />
      </Modal>
    </EDSProvider>
  );
};
