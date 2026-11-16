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
  themeVars,
} from "@epicgames/eds-react";
import {
  AttributeContextMenu,
  type MenuAnchor,
} from "@renderer/components/AttributeContextMenu";
import { ModifyRemoteServerFormConnected } from "@renderer/components/connected/ModifyRemoteServerFormConnected";
import { remoteServerTabAttribute } from "@renderer/components/NavigationTabs/NavigationTabs";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { selectRemoteServers } from "@renderer/state/selectors/remoteServersSelector";
import { removeServer } from "@renderer/state/slices/serversSlice";
import { spacing } from "@renderer/theme/spacing";
import { zIndex, type CssProps } from "@renderer/theme/styles";
import { buildRemoteRepositoriesUrl } from "@renderer/utils/urlHelpers";
import config from "@shared/config";
import { useCallback, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { push } from "redux-first-history";

const contextMenuStyle: CssProps = {
  position: "fixed",
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-start",
  zIndex: zIndex.menuLevel,
  background: themeVars.color.background.elevated.medium,
  borderRadius: themeVars.size.borderRadius[4],
  border: `1px solid ${themeVars.color.border.subdued}`,
  padding: spacing(),
  minWidth: "200px",
};

const contextMenuItemStyle: CssProps = {
  width: "100%",
  justifyContent: "flex-start",
};

const TAB_MENU_GAP = 2;

const tabAnchor = (_event: MouseEvent, target: HTMLElement): MenuAnchor => {
  const rect = target.getBoundingClientRect();
  return {
    top: rect.top - TAB_MENU_GAP,
    bottom: rect.bottom + TAB_MENU_GAP,
    left: rect.left,
    right: rect.right,
  };
};

type ModalMode = "remove" | "modify" | null;

export const RemoteServerContextMenuConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const servers = useAppSelector(selectRemoteServers);

  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [targetServerName, setTargetServerName] = useState<string | null>(null);

  const handleRemoveConfirm = useCallback(() => {
    if (!targetServerName) return;
    dispatch(removeServer(targetServerName));
    const remaining = servers.filter((s) => s.name !== targetServerName);
    if (remaining.length > 0) {
      dispatch(push(buildRemoteRepositoriesUrl(remaining[0].name)));
    } else {
      dispatch(push(config.paths.frontend.repositoriesRemoteBase));
    }
    setModalMode(null);
    setTargetServerName(null);
  }, [dispatch, servers, targetServerName]);

  const handleModalClose = useCallback(() => {
    setModalMode(null);
    setTargetServerName(null);
  }, []);

  const handleSelect = useCallback(
    (mode: ModalMode, serverName: string, hide: () => void) => {
      hide();
      setTargetServerName(serverName);
      setModalMode(mode);
    },
    []
  );

  const handleOpenChange = useCallback(
    (isOpen: boolean) => {
      if (!isOpen) handleModalClose();
    },
    [handleModalClose]
  );

  return (
    <>
      <AttributeContextMenu
        attributeName={remoteServerTabAttribute}
        getAnchor={tabAnchor}
      >
        {({ x, y, attributeValue: serverName, hide }) => {
          return (
            <div css={contextMenuStyle} style={{ top: y, left: x }}>
              <Button
                css={contextMenuItemStyle}
                variant="ghost"
                onClick={() => handleSelect("remove", serverName, hide)}
              >
                {t("remoteServer.contextMenu.remove")}
              </Button>
              <Button
                css={contextMenuItemStyle}
                variant="ghost"
                onClick={() => handleSelect("modify", serverName, hide)}
              >
                {t("remoteServer.contextMenu.modify")}
              </Button>
            </div>
          );
        }}
      </AttributeContextMenu>
      {modalMode === "remove" && targetServerName ? (
        <EDSProvider themeClass={highDensityThemeClass}>
          <Modal
            aria-label="remove-remote-server-dialog"
            isOpen
            width={640}
            onOpenChange={handleOpenChange}
          >
            <ModalHeader
              eyebrow={t("removeRemoteServer.dialog.title", {
                name: targetServerName,
              })}
              closeLabel="close-remove-remote-server-dialog"
              close={handleModalClose}
            />
            <ModalContent>
              <Text variant="paragraphMD">
                <Trans
                  i18nKey="removeRemoteServer.dialog.body"
                  t={t}
                  values={{ name: targetServerName.toUpperCase() }}
                  components={{
                    strong: <strong />,
                  }}
                />
              </Text>
            </ModalContent>
            <ModalFooter
              closeButton={
                <Button variant="solid" onClick={handleModalClose}>
                  {t("confirmationDialog.cancel")}
                </Button>
              }
              submitButton={
                <Button onClick={handleRemoveConfirm}>
                  {t("removeRemoteServer.button.remove")}
                </Button>
              }
            />
          </Modal>
        </EDSProvider>
      ) : null}
      {modalMode === "modify" && targetServerName ? (
        <ModifyRemoteServerFormConnected
          serverName={targetServerName}
          onClose={handleModalClose}
        />
      ) : null}
    </>
  );
};
