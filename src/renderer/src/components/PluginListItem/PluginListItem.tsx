// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  CogIcon,
  EDSProvider,
  highDensityThemeClass,
  IconButton,
  Menu,
  MenuItem,
  MenuSection,
  Tag,
  Text,
  themeVars,
  Tooltip,
} from "@epicgames/eds-react";
import { spacing } from "@renderer/theme/spacing";
import { ellipsisStyle } from "@renderer/theme/styles";
import { memo, useCallback } from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";
import type { PluginRecord } from "@shared/plugins/pluginRecord";
import type { KeyboardEvent, MouseEvent } from "react";

const rowStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
  height: spacing(14),
  padding: spacing(1, 0),
  borderRadius: spacing(1),
  cursor: "pointer",
  "&:hover": {
    backgroundColor: themeVars.color.background.elevated.medium,
  },
};

const selectedStyle: CssProps = {
  backgroundColor: themeVars.color.background.elevated.high,
};

const titleRowStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(1),
  minWidth: 0,
  paddingLeft: spacing(2),
};

// Flex shrink is weighted, not ordered: the id's huge weight makes it absorb
// the whole overflow so the version keeps its exact width (even 1000 still
// shaved a fraction of a pixel, enough to ellipsise it). Only once the id is
// fully collapsed does the version shrink, so the tags and menu stay in the row.
const titleTextStyle: CssProps = {
  fontWeight: 700,
  flexShrink: 1_000_000,
};

const versionStyle: CssProps = {
  flexShrink: 1,
  minWidth: 0,
  maxWidth: "40%",
  color: themeVars.color.foreground.secondary,
};

const dimmedStyle: CssProps = {
  opacity: 0.5,
};

const tagStyle: CssProps = {
  flexShrink: 0,
};

const menuWrapperStyle: CssProps = {
  marginLeft: "auto",
  flexShrink: 0,
};

const descriptionStyle: CssProps = {
  display: "block",
  padding: spacing(0, 2),
};

const errorStyle: CssProps = {
  color: themeVars.color.foreground.critical,
};

const stopPropagation = (event: MouseEvent) => event.stopPropagation();

export interface PluginListItemProps {
  plugin: PluginRecord;
  isSelected: boolean;
  togglePending: boolean;
  onSelect: (id: string) => void;
  onEnable: (id: string) => void;
  onDisable: (id: string) => void;
  onUninstall: (id: string) => void;
  onUnlink: (id: string) => void;
  onReveal: (id: string) => void;
}

export const PluginListItem = memo(function PluginListItem({
  plugin,
  isSelected,
  togglePending,
  onSelect,
  onEnable,
  onDisable,
  onUninstall,
  onUnlink,
  onReveal,
}: PluginListItemProps) {
  const { t } = useTranslation();
  // A dev link is unlinked, never uninstalled: its folder is the author's
  // working copy and must survive removal from the app.
  const isDevLink = plugin.source === "dev";
  const canUninstall = plugin.source === "user";

  const handleClick = useCallback(() => {
    onSelect(plugin.id);
  }, [onSelect, plugin.id]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onSelect(plugin.id);
      }
    },
    [onSelect, plugin.id]
  );

  const handleMenuAction = useCallback(
    (actionId: string | number) => {
      if (actionId === "toggle") {
        // The item is disabled while the toggle is in flight, but the label
        // only flips on the next snapshot, so a second send must not get
        // through even if react-aria lets the action fire.
        if (togglePending) return;
        (plugin.userDisabled ? onEnable : onDisable)(plugin.id);
      } else if (actionId === "reveal") {
        onReveal(plugin.id);
      } else if (actionId === "uninstall") {
        onUninstall(plugin.id);
      } else if (actionId === "unlink") {
        onUnlink(plugin.id);
      }
    },
    [
      plugin.id,
      plugin.userDisabled,
      togglePending,
      onEnable,
      onDisable,
      onReveal,
      onUninstall,
      onUnlink,
    ]
  );

  // MenuSection warns on null children, so the list is built rather than
  // conditionally rendered.
  const menuItems = [
    <MenuItem id="toggle" key="toggle" disabled={togglePending}>
      {t(plugin.userDisabled ? "plugins.enable" : "plugins.disable")}
    </MenuItem>,
    <MenuItem id="reveal" key="reveal">
      {t("plugins.reveal")}
    </MenuItem>,
  ];
  if (canUninstall) {
    menuItems.push(
      <MenuItem id="uninstall" key="uninstall">
        {t("plugins.uninstall")}
      </MenuItem>
    );
  }
  if (isDevLink) {
    menuItems.push(
      <MenuItem id="unlink" key="unlink" color="critical">
        {t("plugins.unlink")}
      </MenuItem>
    );
  }

  // The design fades only the text when disabled; the menu trigger stays
  // fully opaque so re-enabling is still an obvious affordance.
  const textStyle = plugin.userDisabled ? dimmedStyle : undefined;

  return (
    <div
      role="listitem"
      aria-current={isSelected || undefined}
      data-plugin-id={plugin.id}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      css={[rowStyle, isSelected && selectedStyle]}
      onClick={handleClick}
    >
      <div css={titleRowStyle}>
        <Text
          variant="listMD"
          css={[ellipsisStyle, titleTextStyle, textStyle]}
          data-testid="plugin-row-title"
        >
          {plugin.id}
        </Text>
        <Text
          variant="listSM"
          css={[ellipsisStyle, versionStyle, textStyle]}
          data-testid="plugin-row-version"
        >
          {t("plugins.version", { version: plugin.version })}
        </Text>
        {isDevLink && (
          <Tooltip label={t("plugins.tag.dev.tooltip")}>
            <Tag label={t("plugins.source.dev")} size="sm" css={tagStyle} />
          </Tooltip>
        )}
        {plugin.userDisabled && (
          <Tag
            label={t("plugins.disabled")}
            color="neutral"
            size="sm"
            css={tagStyle}
          />
        )}
        {plugin.needsRestart && (
          <Tooltip label={t("plugins.tag.restart.tooltip")}>
            <Tag
              label={t("plugins.restartToApply")}
              color="blue"
              size="sm"
              css={tagStyle}
            />
          </Tooltip>
        )}
        <span css={menuWrapperStyle} onClick={stopPropagation}>
          <EDSProvider themeClass={highDensityThemeClass}>
            <Menu
              trigger={
                <IconButton
                  icon={<CogIcon />}
                  variant="ghost"
                  size="md"
                  aria-label={t("plugins.actions")}
                />
              }
              onAction={handleMenuAction}
            >
              <MenuSection>{menuItems}</MenuSection>
            </Menu>
          </EDSProvider>
        </span>
      </div>
      {plugin.error ? (
        <Text
          variant="listSM"
          css={[ellipsisStyle, descriptionStyle, errorStyle, textStyle]}
          data-testid="plugin-row-description"
        >
          {t("plugins.error", { error: plugin.error })}
        </Text>
      ) : plugin.description ? (
        <Text
          variant="listSM"
          css={[ellipsisStyle, descriptionStyle, textStyle]}
          data-testid="plugin-row-description"
        >
          {plugin.description}
        </Text>
      ) : null}
    </div>
  );
});
