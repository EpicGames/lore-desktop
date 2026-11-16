// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  CloudArrowDownIcon,
  Segment,
  SegmentedControl,
  Text,
  TrayIcon,
  themeVars,
} from "@epicgames/eds-react";
import { NewRemoteServerFormConnected } from "@renderer/components/connected/NewRemoteServerFormConnected";
import { RemoteServerContextMenuConnected } from "@renderer/components/connected/RemoteServerContextMenuConnected";
import { SettingsMenuConnected } from "@renderer/components/connected/SettingsMenuConnected";
import { NavigationTabs } from "@renderer/components/NavigationTabs";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { selectRemoteServers } from "@renderer/state/selectors/remoteServersSelector";
import { reorderServers } from "@renderer/state/slices/serversSlice";
import { spacing } from "@renderer/theme/spacing";
import { type CssProps } from "@renderer/theme/styles";
import { buildRemoteRepositoriesUrl } from "@renderer/utils/urlHelpers";
import config from "@shared/config";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation } from "react-router-dom";
import { push } from "redux-first-history";

const layoutStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  height: "100%",
  overflow: "hidden",
};

const outletContainerStyle: CssProps = {
  flex: 1,
  minHeight: 0,
  overflow: "hidden",
};

const headerStyle: CssProps = {
  position: "relative",
  display: "flex",
  flexDirection: "column",
  padding: spacing(1, 2),
  borderBottom: `1px solid ${themeVars.color.border.subtle}`,
};

const titleRowStyle: CssProps = {
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  padding: spacing(1, 0),
  gap: spacing(1),
};

const topRightAnchorStyle: CssProps = {
  position: "absolute",
  top: spacing(1.5),
  right: spacing(2),
};

const tabsStyle: CssProps = {
  height: spacing(7),
  width: "fit-content",
  padding: spacing(1),
  gap: spacing(0.5),
  "& > button": {
    flex: "0 0 auto",
  },
};

export function RepositoriesLayout() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const location = useLocation();
  const servers = useAppSelector(selectRemoteServers);
  const [isAddRemoteOpen, setIsAddRemoteOpen] = useState(false);

  const isRemote = useMemo(
    () =>
      location.pathname.startsWith(
        config.paths.frontend.repositoriesRemoteBase
      ),
    [location.pathname]
  );
  const segmentValue = isRemote ? "remote" : "local";

  const handleSegmentChange = useCallback(
    (value: string) => {
      if (value === "local") {
        dispatch(push(config.paths.frontend.repositoriesLocal));
      } else {
        const firstServer = servers[0];
        dispatch(
          push(
            firstServer
              ? buildRemoteRepositoriesUrl(firstServer.name)
              : config.paths.frontend.repositoriesRemoteBase
          )
        );
      }
    },
    [dispatch, servers]
  );

  const handleAddRemote = useCallback(() => setIsAddRemoteOpen(true), []);
  const handleAddRemoteClose = useCallback(() => setIsAddRemoteOpen(false), []);
  const handleReorder = useCallback(
    (from: number, to: number) => dispatch(reorderServers({ from, to })),
    [dispatch]
  );

  const remoteTabs = useMemo(
    () =>
      servers.map((server) => ({
        label: server.name,
        path: buildRemoteRepositoriesUrl(server.name),
        remoteServerName: server.name,
      })),
    [servers]
  );

  return (
    <div css={layoutStyle}>
      <div css={headerStyle}>
        <div css={topRightAnchorStyle}>
          <SettingsMenuConnected />
        </div>
        <div css={titleRowStyle}>
          <Text variant="headingLG">{t("repositories.title")}</Text>
          <SegmentedControl
            value={segmentValue}
            size="sm"
            layout="icon-and-label"
            css={tabsStyle}
            aria-label="Repository location"
            onChange={handleSegmentChange}
          >
            <Segment
              value="local"
              label={t("repositories.segment.local")}
              icon={<TrayIcon />}
            />
            <Segment
              value="remote"
              label={t("repositories.segment.remote")}
              icon={<CloudArrowDownIcon />}
            />
          </SegmentedControl>
        </div>
        {isRemote && (
          <NavigationTabs
            tabsData={remoteTabs}
            currentPath={location.pathname}
            onAdd={handleAddRemote}
            onReorder={handleReorder}
          />
        )}
      </div>
      <div css={outletContainerStyle}>
        <Outlet context={{ openAddRemote: handleAddRemote }} />
      </div>
      {isAddRemoteOpen ? (
        <NewRemoteServerFormConnected onClose={handleAddRemoteClose} />
      ) : null}
      {isRemote ? <RemoteServerContextMenuConnected /> : null}
    </div>
  );
}
