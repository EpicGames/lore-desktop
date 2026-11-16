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
import { openPluginsScreen } from "@renderer/state/slices/pluginsScreenSlice";
import { openUpdatesModal } from "@renderer/state/slices/updatesSlice";
import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";

import { setPluginsScreenOpener } from "../PluginsScreenConnected/pluginsScreenOpener";

import type { CssProps } from "@renderer/theme/styles";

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

  const handleAction = useCallback(
    (id: string | number) => {
      if (id === "plugins") {
        setPluginsScreenOpener(triggerRef.current);
        dispatch(openPluginsScreen());
      } else if (id === "about") {
        dispatch(openUpdatesModal());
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
            <MenuItem id="plugins">{t("settings.menu.plugins")}</MenuItem>
            <MenuItem id="about">{t("settings.menu.about")}</MenuItem>
          </MenuSection>
        </Menu>
      </EDSProvider>
      {hasUpdate && (
        <div css={updateDotStyle} data-testid="settings-update-dot" />
      )}
    </div>
  );
};
