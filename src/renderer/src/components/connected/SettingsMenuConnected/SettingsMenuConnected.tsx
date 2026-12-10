// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  CogIcon,
  EDSProvider,
  IconButton,
  Menu,
  MenuItem,
  MenuSection,
  highDensityThemeClass,
  themeVars,
} from "@epicgames/eds-react";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import { openPrivacySettings } from "@renderer/state/slices/observabilitySlice";
import { openPerformanceSettings } from "@renderer/state/slices/performanceSettingsSlice";
import { openPluginsScreen } from "@renderer/state/slices/pluginsScreenSlice";
import { openUpdatesModal } from "@renderer/state/slices/updatesSlice";
import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";

import { setPluginsScreenOpener } from "../PluginsScreenConnected/pluginsScreenOpener";

import type { CssProps } from "@renderer/theme/styles";

type SettingsMenuItem = {
  id: "performance" | "plugins" | "privacy" | "about";
  label: string;
};

const PERFORMANCE_ITEM: SettingsMenuItem = {
  id: "performance",
  label: "settings.menu.performance",
};
const PLUGINS_ITEM: SettingsMenuItem = {
  id: "plugins",
  label: "settings.menu.plugins",
};
const PRIVACY_ITEM: SettingsMenuItem = {
  id: "privacy",
  label: "settings.menu.privacy",
};
const ABOUT_ITEM: SettingsMenuItem = {
  id: "about",
  label: "settings.menu.about",
};
// MenuSection only accepts MenuItem children, so a hidden item is left out of
// the list rather than rendered as null.
const LOCAL_MENU_ITEMS = [PERFORMANCE_ITEM, PLUGINS_ITEM, ABOUT_ITEM];
const REMOTE_MENU_ITEMS = [
  PERFORMANCE_ITEM,
  PLUGINS_ITEM,
  PRIVACY_ITEM,
  ABOUT_ITEM,
];

const wrapperStyle: CssProps = {
  position: "relative",
  display: "inline-flex",
};

const updateDotStyle: CssProps = {
  position: "absolute",
  top: 5,
  right: 5,
  width: 7,
  height: 7,
  borderRadius: "50%",
  background: themeVars.color.foreground.success,
  border: `1.5px solid ${themeVars.color.neutral[100]}`,
  pointerEvents: "none",
};

export const SettingsMenuConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const updateStatus = useAppSelector(
    (state) => state.updates.updateStatus.status
  );
  const hasUpdate = updateStatus === "available" || updateStatus === "ready";
  const remoteObservability = useAppSelector(
    (state) => state.observability.remote
  );
  const menuItems = remoteObservability ? REMOTE_MENU_ITEMS : LOCAL_MENU_ITEMS;

  const handleAction = useCallback(
    (id: string | number) => {
      if (id === "performance") {
        dispatch(openPerformanceSettings());
      } else if (id === "plugins") {
        setPluginsScreenOpener(triggerRef.current);
        dispatch(openPluginsScreen());
      } else if (id === "about") {
        dispatch(openUpdatesModal());
      } else if (id === "privacy") {
        dispatch(openPrivacySettings());
      }
    },
    [dispatch]
  );

  return (
    <div css={wrapperStyle}>
      <EDSProvider themeClass={highDensityThemeClass}>
        <Menu
          trigger={
            <IconButton
              ref={triggerRef}
              aria-label={t("settings.menu.aria.trigger")}
              data-testid="settings-menu-button"
              icon={<CogIcon />}
              size="md"
              variant="ghost"
              round
            />
          }
          onAction={handleAction}
        >
          <MenuSection>
            {menuItems.map((item) => (
              <MenuItem key={item.id} id={item.id}>
                {t(item.label)}
              </MenuItem>
            ))}
          </MenuSection>
        </Menu>
      </EDSProvider>
      {hasUpdate && (
        <div css={updateDotStyle} data-testid="settings-update-dot" />
      )}
    </div>
  );
};
