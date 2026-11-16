// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Button, Tag, Text, themeVars, Tooltip } from "@epicgames/eds-react";
import { FilesTreeMarkdownFile } from "@renderer/components/FilesTreeMarkdownFile";
import {
  disablePlugin,
  enablePlugin,
  revealPlugin,
  uninstallPlugin,
  unlinkDevPlugin,
} from "@renderer/state/actions/pluginsManagement";
import { useAppDispatch, useAppSelector } from "@renderer/state/hooks";
import {
  selectPendingToggleIds,
  selectSelectedPlugin,
} from "@renderer/state/selectors/pluginsScreenSelector";
import { spacing } from "@renderer/theme/spacing";
import { centeredBoxStyle, ellipsisStyle } from "@renderer/theme/styles";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CssProps } from "@renderer/theme/styles";
import type { PluginRecord, PluginSource } from "@shared/plugins/pluginRecord";

const paneStyle: CssProps = {
  flex: 1,
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
};

const detailHeaderStyle: CssProps = {
  display: "flex",
  flexDirection: "column",
  gap: spacing(2),
  padding: spacing(4),
  borderBottom: `1px solid ${themeVars.color.border.subtle}`,
};

const titleRowStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(2),
  minWidth: 0,
};

const titleStyle: CssProps = {
  flex: 1,
  minWidth: 0,
};

const metaRowStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(2),
  flexWrap: "wrap",
};

const secondaryTextStyle: CssProps = {
  color: themeVars.color.foreground.secondary,
};

const errorStyle: CssProps = {
  color: themeVars.color.foreground.critical,
};

const actionsStyle: CssProps = {
  display: "flex",
  alignItems: "center",
  gap: spacing(2),
  flexShrink: 0,
};

const contentStyle: CssProps = {
  flex: 1,
  minHeight: 0,
  overflow: "hidden",
};

const descriptionStyle: CssProps = {
  display: "block",
  height: "100%",
  padding: spacing(4),
  overflowY: "auto",
};

const sourceLabelKey: Record<PluginSource, string> = {
  bundled: "plugins.source.bundled",
  user: "plugins.source.user",
  dev: "plugins.source.dev",
};

type ReadmeState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "loaded"; content: string | null };

const usePluginReadme = (plugin: PluginRecord | undefined): ReadmeState => {
  const [state, setState] = useState<ReadmeState>({ status: "idle" });
  const pluginId = plugin?.id;
  const hasReadme = plugin?.hasReadme ?? false;
  // A replace-install keeps the id, so the version is what tells us the
  // README on disk may have changed.
  const version = plugin?.version;

  useEffect(() => {
    if (!pluginId || !hasReadme) {
      setState({ status: "idle" });
      return;
    }

    let cancelled = false;
    setState({ status: "loading" });
    window.api
      .pluginMgmtReadme(pluginId)
      .then((content) => {
        if (!cancelled) setState({ status: "loaded", content });
      })
      .catch(() => {
        // A README that fails to load is not worth an error state: the
        // description is a complete fallback.
        if (!cancelled) setState({ status: "loaded", content: null });
      });

    return () => {
      cancelled = true;
    };
  }, [pluginId, hasReadme, version]);

  return state;
};

export const PluginDetailPaneConnected = () => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const plugin = useAppSelector(selectSelectedPlugin);
  const readme = usePluginReadme(plugin);
  const togglePending = useAppSelector((state) =>
    plugin ? selectPendingToggleIds(state).includes(plugin.id) : false
  );

  const handleToggle = useCallback(() => {
    // The button label only flips on the next snapshot, so a second press
    // while the request is in flight would re-send the same mutation.
    if (!plugin || togglePending) return;
    dispatch((plugin.userDisabled ? enablePlugin : disablePlugin)(plugin.id));
  }, [dispatch, plugin, togglePending]);

  const handleUninstall = useCallback(() => {
    if (!plugin) return;
    dispatch(uninstallPlugin(plugin.id));
  }, [dispatch, plugin]);

  const handleUnlink = useCallback(() => {
    if (!plugin) return;
    dispatch(unlinkDevPlugin(plugin.id));
  }, [dispatch, plugin]);

  const handleReveal = useCallback(() => {
    if (!plugin) return;
    dispatch(revealPlugin(plugin.id));
  }, [dispatch, plugin]);

  if (!plugin) {
    return (
      <div css={[paneStyle, centeredBoxStyle]}>
        <Text variant="paragraphMD" css={secondaryTextStyle}>
          {t("plugins.selectPrompt")}
        </Text>
      </div>
    );
  }

  const readmeContent = readme.status === "loaded" ? readme.content : null;
  const sourceTag = <Tag label={t(sourceLabelKey[plugin.source])} size="sm" />;

  return (
    <div css={paneStyle} data-testid="plugin-detail-pane">
      <div css={detailHeaderStyle}>
        <div css={titleRowStyle}>
          <Text variant="headingMD" css={[ellipsisStyle, titleStyle]}>
            {plugin.id}
          </Text>
          <div css={actionsStyle} data-testid="plugin-detail-actions">
            <Button variant="outline" onClick={handleReveal}>
              {t("plugins.reveal")}
            </Button>
            <Button
              variant="outline"
              disabled={togglePending}
              onClick={handleToggle}
            >
              {t(plugin.userDisabled ? "plugins.enable" : "plugins.disable")}
            </Button>
            {plugin.source === "user" && (
              <Button variant="critical" onClick={handleUninstall}>
                {t("plugins.uninstall")}
              </Button>
            )}
            {plugin.source === "dev" && (
              <Button variant="critical" onClick={handleUnlink}>
                {t("plugins.unlink")}
              </Button>
            )}
          </div>
        </div>
        <div css={metaRowStyle}>
          <Text variant="listSM" css={secondaryTextStyle}>
            {t("plugins.version", { version: plugin.version })}
          </Text>
          {plugin.source === "dev" ? (
            <Tooltip label={t("plugins.tag.dev.tooltip")}>{sourceTag}</Tooltip>
          ) : (
            sourceTag
          )}
          {plugin.userDisabled && (
            <Tag label={t("plugins.disabled")} color="neutral" size="sm" />
          )}
          {plugin.needsRestart && (
            <Tooltip label={t("plugins.tag.restart.tooltip")}>
              <Tag label={t("plugins.restartToApply")} color="blue" size="sm" />
            </Tooltip>
          )}
        </div>
        {plugin.error && (
          <Text variant="paragraphSM" css={errorStyle}>
            {t("plugins.error", { error: plugin.error })}
          </Text>
        )}
      </div>
      <div css={contentStyle}>
        {readme.status === "loading" ? (
          <Text
            variant="paragraphSM"
            css={[descriptionStyle, secondaryTextStyle]}
          >
            {t("plugins.readme.loading")}
          </Text>
        ) : readmeContent !== null ? (
          <FilesTreeMarkdownFile content={readmeContent} />
        ) : (
          <Text variant="paragraphMD" css={descriptionStyle}>
            {plugin.description ?? t("plugins.noDescription")}
          </Text>
        )}
      </div>
    </div>
  );
};
