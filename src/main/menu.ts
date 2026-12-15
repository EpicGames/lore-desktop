// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import config from "@shared/config";
import { app, Menu, shell } from "electron";

import { showAboutWindow } from "./aboutWindow";
import { uiStrings } from "./uiStrings";

import type { RecentProject } from "./database/database";
import type { MenuItemConstructorOptions } from "electron";

type MenuItem = MenuItemConstructorOptions;

interface MenuCallbacks {
  onOpen: () => void;
  onOpenRecent: (projectPath: string) => void;
  onClearRecent: () => void;
}

const isMac = process.platform === "darwin";
const isDev = !app.isPackaged;

const separator: MenuItem = { type: "separator" };

const macEditExtras: MenuItem[] = [
  { role: "pasteAndMatchStyle" },
  { role: "delete" },
  { role: "selectAll" },
];

const nonMacEditExtras: MenuItem[] = [
  { role: "delete" },
  separator,
  { role: "selectAll" },
];

const devViewItems: MenuItem[] = [
  { role: "reload" },
  { role: "forceReload" },
  { role: "toggleDevTools" },
  separator,
];

export function buildApplicationMenu(
  recentProjects?: RecentProject[],
  callbacks?: MenuCallbacks
): void {
  const strings = uiStrings();

  const macAppMenu: MenuItem[] = [
    {
      label: strings.menu.aboutApp,
      click: () => showAboutWindow(),
    },
    separator,
    ...(isDev ? [{ role: "services" } as MenuItem, separator] : []),
    { role: "hide" },
    { role: "hideOthers" },
    { role: "unhide" },
    separator,
    { role: "quit" },
  ];

  app.setName("Lore Desktop");
  app.setAboutPanelOptions({
    applicationName: "Lore Desktop",
    applicationVersion: app.getVersion(),
    // Setting version empty as we don't have build numbers baked in currently
    version: "",
  });

  const recentSubmenu: MenuItem[] =
    recentProjects?.length && callbacks
      ? [
          ...recentProjects.map(
            (project): MenuItem => ({
              label: project.name,
              sublabel: project.path,
              click: () => callbacks.onOpenRecent(project.path),
            })
          ),
          separator,
          {
            label: strings.menu.clearRecent,
            click: () => callbacks.onClearRecent(),
          },
        ]
      : [];

  const fileSubmenu: MenuItem[] = [
    ...(callbacks
      ? [
          {
            label: strings.menu.open,
            accelerator: "CmdOrCtrl+O",
            click: () => callbacks.onOpen(),
          },
        ]
      : []),
    ...(recentSubmenu.length
      ? [{ label: strings.menu.openRecent, submenu: recentSubmenu }, separator]
      : []),
    isMac ? { role: "close" } : { role: "quit" },
  ];

  const template: MenuItem[] = [
    ...(isMac ? [{ label: "Lore Desktop", submenu: macAppMenu }] : []),

    {
      label: strings.menu.file,
      submenu: fileSubmenu,
    },

    {
      label: strings.menu.edit,
      submenu: [
        { role: "undo" },
        { role: "redo" },
        separator,
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        ...(isMac ? macEditExtras : nonMacEditExtras),
      ],
    },

    {
      label: strings.menu.view,
      submenu: [
        ...(isDev ? devViewItems : []),
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        separator,
        { role: "togglefullscreen" },
      ],
    },

    {
      label: strings.menu.window,
      submenu: [
        { role: "minimize" },
        { role: "zoom" },
        ...(isMac
          ? [separator, { role: "front" } as MenuItem]
          : [{ role: "close" } as MenuItem]),
      ],
    },

    {
      label: strings.menu.help,
      submenu: [
        {
          label: strings.menu.discord,
          click: () => void shell.openExternal(config.urls.discord),
        },
        separator,
        {
          label: strings.menu.privacyPolicy,
          click: () => void shell.openExternal(config.urls.privacyPolicy),
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}
