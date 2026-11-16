// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18n from "@renderer/utils/i18n";
import { describe, expect, it } from "vitest";

describe("Plugins translations", () => {
  it("exposes real copy for headline keys", () => {
    expect(i18n.t("plugins.title")).toBe("Plugins");
    expect(i18n.t("settings.menu.about")).toBe("About / Updates");
    expect(i18n.t("plugins.restartToApply")).toBe("Restart to apply");
    expect(i18n.t("plugins.disabled")).toBe("Disabled");
    expect(i18n.t("plugins.install.title")).toBe("Add plugin");
    expect(i18n.t("plugins.linkDev")).toBe(
      "Link a plugin folder (development)"
    );
    expect(i18n.t("plugins.unlink")).toBe("Unlink");
    expect(i18n.t("plugins.unlink.confirm")).toBe("Unlink");
  });

  // The unlink dialog names the plugin, so both strings must interpolate.
  it("interpolates the plugin name into the unlink dialog copy", () => {
    expect(i18n.t("plugins.unlink.title", { name: "devtool" })).toBe(
      "Unlink devtool"
    );
    expect(i18n.t("plugins.unlink.text", { name: "devtool" })).toContain(
      "devtool"
    );
    expect(i18n.t("plugins.unlink.text", { name: "devtool" })).not.toContain(
      "{{"
    );
  });

  it("spells out the dev-tag tooltip and the banner dismiss label", () => {
    expect(i18n.t("plugins.tag.dev.tooltip")).toBe(
      "Linked folder — reloads when dist/ changes. Run pnpm dev in the plugin folder."
    );
    expect(i18n.t("plugins.tag.restart.tooltip")).toBe(
      "Restart to apply — the plugin's UI could not be loaded live."
    );
    expect(i18n.t("plugins.aria.dismissError")).toBe("Dismiss error");
  });

  // The dev-reload failure names the plugin and carries the bare error.
  it("interpolates the plugin id and the message into the reload-failure copy", () => {
    const copy = i18n.t("plugins.devReloadFailed", {
      id: "devtool",
      message: "manifest missing",
    });

    expect(copy).toBe("devtool failed to reload: manifest missing");
    expect(copy).not.toContain("{{");
  });

  // The inline banner names the plugin the mutation failed for.
  it("interpolates the plugin id and the message into the mutation-banner copy", () => {
    const copy = i18n.t("plugins.mutationError", {
      id: "devtool",
      message: "not installed",
    });

    expect(copy).toBe("devtool: not installed");
    expect(copy).not.toContain("{{");
  });

  it("has real content for all plugins translation keys", () => {
    const keys = [
      "settings.menu.plugins",
      "settings.menu.about",
      "settings.menu.aria.trigger",
      "plugins.title",
      "plugins.installed",
      "plugins.hideDisabled",
      "plugins.refresh",
      "plugins.add",
      "plugins.close",
      "plugins.loading",
      "plugins.loadError",
      "plugins.empty",
      "plugins.empty.filtered",
      "plugins.selectPrompt",
      "plugins.disabled",
      "plugins.enable",
      "plugins.disable",
      "plugins.uninstall",
      "plugins.unlink",
      "plugins.linkDev",
      "plugins.actions",
      "plugins.reveal",
      "plugins.restartToApply",
      "plugins.version",
      "plugins.source.bundled",
      "plugins.source.user",
      "plugins.source.dev",
      "plugins.tag.dev.tooltip",
      "plugins.tag.restart.tooltip",
      "plugins.devReloadFailed",
      "plugins.mutationError",
      "plugins.error",
      "plugins.noDescription",
      "plugins.readme.loading",
      "plugins.uninstall.title",
      "plugins.uninstall.text",
      "plugins.uninstall.confirm",
      "plugins.unlink.title",
      "plugins.unlink.text",
      "plugins.unlink.confirm",
      "plugins.install.title",
      "plugins.install.dropHeading",
      "plugins.install.dropBrowse",
      "plugins.install.dropHint",
      "plugins.install.refused",
      "plugins.install.installingFile",
      "plugins.install.installed",
      "plugins.install.cancelled",
      "plugins.install.remove",
      "plugins.install.install",
      "plugins.install.phase.validating",
      "plugins.install.phase.extracting",
      "plugins.install.phase.checking",
      "plugins.install.phase.installing",
      "plugins.install.phase.activating",
      "plugins.install.error",
      "plugins.install.filter",
      "plugins.install.replace.title",
      "plugins.install.replace.text",
      "plugins.install.replace.confirm",
      "plugins.aria.screen",
      "plugins.aria.list",
      "plugins.aria.loading",
      "plugins.aria.installedCount",
      "plugins.aria.installModal",
      "plugins.aria.installModalClose",
      "plugins.aria.dropZone",
      "plugins.aria.dismissError",
      "plugins.search.placeholder",
      "plugins.search.clear",
      "plugins.search.noResults",
    ];

    keys.forEach((key) => {
      const translated = i18n.t(key);
      expect(translated).toBeTruthy();
      expect(translated).not.toBe(key);
    });
  });
});
