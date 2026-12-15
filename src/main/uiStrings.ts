// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Native menus and dialogs live in main, which has no i18next instance, so the
// handful of strings the OS renders for us come from this table instead. Keys
// mirror the renderer's translation file where the two describe the same thing.
export type UiLanguage = "en" | "zh";

export interface UiStrings {
  menu: {
    file: string;
    edit: string;
    view: string;
    window: string;
    help: string;
    open: string;
    openRecent: string;
    clearRecent: string;
    aboutApp: string;
    discord: string;
    privacyPolicy: string;
  };
  aboutWindow: {
    title: string;
    version: (version: string) => string;
    privacyPolicy: string;
  };
  openFolder: {
    title: string;
    button: string;
  };
  addRepository: {
    title: string;
    message: (path: string) => string;
    detail: string;
    add: string;
    cancel: string;
  };
  confirmRepositoryLocation: {
    title: string;
    message: (path: string) => string;
    detail: string;
    continue: string;
    cancel: string;
  };
  pickRepository: {
    title: string;
    button: string;
  };
  pickNewRepositoryLocation: {
    title: string;
    button: string;
  };
  chooseSharedStoreFolder: {
    title: string;
    button: string;
  };
  openFile: {
    title: string;
  };
  openViewFile: {
    title: string;
    viewFiles: string;
    allFiles: string;
  };
  openWith: {
    title: string;
    button: string;
    applications: string;
  };
  installPlugin: {
    title: string;
    install: string;
    replace: string;
    installMessage: (id: string, version: string) => string;
    replaceMessage: (
      id: string,
      existingVersion: string,
      version: string
    ) => string;
    from: (zipName: string, runsCode: string) => string;
    runsCode: string;
    cancel: string;
  };
  shareDiagnostics: {
    title: string;
    message: string;
    detail: string;
    share: string;
    dontShare: string;
  };
  downloadDestination: {
    title: string;
  };
  deleteRepository: {
    title: string;
    message: (path: string, trash: string) => string;
    moveToTrash: (trash: string) => string;
    cancel: string;
    uncheckable: string;
    noChanges: string;
    uncommitted: (count: number, trash: string) => string;
  };
  performanceSettings: {
    title: string;
    message: string;
    detail: (change: string) => string;
    apply: string;
    cancel: string;
    changeService: (on: boolean) => string;
    changeSharedStore: (on: boolean) => string;
    resetSharedStore: string;
    join: string;
  };
}

const en: UiStrings = {
  menu: {
    file: "File",
    edit: "Edit",
    view: "View",
    window: "Window",
    help: "Help",
    open: "Open...",
    openRecent: "Open Recent",
    clearRecent: "Clear Recent Projects",
    aboutApp: "About Lore Desktop",
    discord: "Join us on Discord",
    privacyPolicy: "Privacy Policy",
  },
  aboutWindow: {
    title: "About Lore Desktop",
    version: (version) => `Version ${version}`,
    privacyPolicy: "Privacy Policy",
  },
  openFolder: {
    title: "Open Folder",
    button: "Open Folder",
  },
  addRepository: {
    title: "Add Repository",
    message: (path) => `Add ${path} to Lore Desktop's known repositories?`,
    detail:
      "Lore Desktop only opens or deletes folders it knows are repositories. Add this one only if you recognise it.",
    add: "Add Repository",
    cancel: "Cancel",
  },
  confirmRepositoryLocation: {
    title: "Confirm Repository Location",
    message: (path) => `Put the repository in ${path}?`,
    detail:
      "This location was not chosen with Browse. Continue only if you entered it yourself.",
    continue: "Continue",
    cancel: "Cancel",
  },
  pickRepository: {
    title: "Add an Existing Repository",
    button: "Add Repository",
  },
  pickNewRepositoryLocation: {
    title: "Choose Where to Create the Repository",
    button: "Choose",
  },
  chooseSharedStoreFolder: {
    title: "Choose Shared Store Folder",
    button: "Choose",
  },
  openFile: {
    title: "Open File",
  },
  openViewFile: {
    title: "Load a View File",
    viewFiles: "View files",
    allFiles: "All files",
  },
  openWith: {
    title: "Open With",
    button: "Open",
    applications: "Applications",
  },
  installPlugin: {
    title: "Install Plugin",
    install: "Install",
    replace: "Replace",
    installMessage: (id, version) => `Install ${id} ${version}?`,
    replaceMessage: (id, existingVersion, version) =>
      `Replace ${id} ${existingVersion} with version ${version}?`,
    from: (zipName, runsCode) => `From ${zipName}. ${runsCode}`,
    runsCode:
      "Plugins run code inside Lore Desktop with access to your repositories. Continue only if you trust where this plugin came from.",
    cancel: "Cancel",
  },
  shareDiagnostics: {
    title: "Lore Desktop",
    message: "Share diagnostics with Epic?",
    detail:
      "Lore Desktop will send timings of Lore commands, with no file names, paths, branch names or commit messages.",
    share: "Share diagnostics",
    dontShare: "Don't share",
  },
  downloadDestination: {
    title: "Select destination folder",
  },
  deleteRepository: {
    title: "Delete Repository",
    message: (path, trash) => `Move ${path} to the ${trash}?`,
    moveToTrash: (trash) => `Move to ${trash}`,
    cancel: "Cancel",
    uncheckable:
      "Lore Desktop could not check this repository for uncommitted changes.",
    noChanges: "There are no uncommitted changes.",
    uncommitted: (count, trash) => {
      const noun = count === 1 ? "change" : "changes";
      return `It has ${count} uncommitted ${noun}, which go to the ${trash} with it.`;
    },
  },
  performanceSettings: {
    title: "Lore Desktop",
    message: "Update Lore performance settings?",
    detail: (change) => `Lore Desktop will ${change}.`,
    apply: "Apply change",
    cancel: "Cancel",
    changeService: (on) =>
      on
        ? "enable and start the Lore background service"
        : "disable and stop the Lore background service",
    changeSharedStore: (on) =>
      on
        ? "use a shared store for new clones"
        : "stop using a shared store for new clones",
    resetSharedStore: "reset the shared store folder to the system default",
    join: ", and ",
  },
};

const zh: UiStrings = {
  menu: {
    file: "文件",
    edit: "编辑",
    view: "视图",
    window: "窗口",
    help: "帮助",
    open: "打开…",
    openRecent: "打开最近",
    clearRecent: "清除最近项目",
    aboutApp: "关于 Lore Desktop",
    discord: "加入我们的 Discord",
    privacyPolicy: "隐私政策",
  },
  aboutWindow: {
    title: "关于 Lore Desktop",
    version: (version) => `版本 ${version}`,
    privacyPolicy: "隐私政策",
  },
  openFolder: {
    title: "打开文件夹",
    button: "打开文件夹",
  },
  addRepository: {
    title: "添加仓库",
    message: (path) => `将 ${path} 添加为 Lore Desktop 的已知仓库？`,
    detail:
      "Lore Desktop 只会打开或删除它确认为仓库的文件夹。请只在你能确认该文件夹时添加它。",
    add: "添加仓库",
    cancel: "取消",
  },
  confirmRepositoryLocation: {
    title: "确认仓库位置",
    message: (path) => `将仓库放在 ${path}？`,
    detail: "该位置不是通过“浏览”选择的。请仅在你亲自输入了该路径时继续。",
    continue: "继续",
    cancel: "取消",
  },
  pickRepository: {
    title: "添加已有仓库",
    button: "添加仓库",
  },
  pickNewRepositoryLocation: {
    title: "选择仓库的创建位置",
    button: "选择",
  },
  chooseSharedStoreFolder: {
    title: "选择共享存储文件夹",
    button: "选择",
  },
  openFile: {
    title: "打开文件",
  },
  openViewFile: {
    title: "加载视图文件",
    viewFiles: "视图文件",
    allFiles: "所有文件",
  },
  openWith: {
    title: "打开方式",
    button: "打开",
    applications: "应用程序",
  },
  installPlugin: {
    title: "安装插件",
    install: "安装",
    replace: "替换",
    installMessage: (id, version) => `安装 ${id} ${version}？`,
    replaceMessage: (id, existingVersion, version) =>
      `将 ${id} ${existingVersion} 替换为版本 ${version}？`,
    from: (zipName, runsCode) => `来自 ${zipName}。${runsCode}`,
    runsCode:
      "插件会在 Lore Desktop 内运行代码，并可访问你的仓库。请仅在你信任该插件来源时才继续。",
    cancel: "取消",
  },
  shareDiagnostics: {
    title: "Lore Desktop",
    message: "与 Epic 共享诊断数据？",
    detail:
      "Lore Desktop 会发送 Lore 命令的耗时数据，不包含文件名、路径、分支名或提交信息。",
    share: "共享诊断数据",
    dontShare: "不共享",
  },
  downloadDestination: {
    title: "选择目标文件夹",
  },
  deleteRepository: {
    title: "删除仓库",
    message: (path, trash) => `将 ${path} 移到${trash}？`,
    moveToTrash: (trash) => `移到${trash}`,
    cancel: "取消",
    uncheckable: "Lore Desktop 无法检查该仓库是否有未提交的改动。",
    noChanges: "没有未提交的改动。",
    uncommitted: (count, trash) =>
      `其中有 ${count} 个未提交的改动，会随仓库一起移到${trash}。`,
  },
  performanceSettings: {
    title: "Lore Desktop",
    message: "更新 Lore 性能设置？",
    detail: (change) => `Lore Desktop 将${change}。`,
    apply: "应用更改",
    cancel: "取消",
    changeService: (on) =>
      on ? "启用并启动 Lore 后台服务" : "停用并停止 Lore 后台服务",
    changeSharedStore: (on) =>
      on ? "为新的克隆使用共享存储" : "不再为新的克隆使用共享存储",
    resetSharedStore: "把共享存储文件夹重置为系统默认位置",
    join: "，并",
  },
};

// The mock in unit tests replaces the electron module with just the dialog
// functions, so this module must not import from electron: the language is
// pushed in once by src/main/index.ts after `app` is ready. Until then, and in
// tests, the strings stay English.
export const uiLanguageFromLocale = (locale: string): UiLanguage =>
  locale.toLowerCase().startsWith("zh") ? "zh" : "en";

let currentLanguage: UiLanguage = "en";

export const setUiLanguage = (language: UiLanguage): void => {
  currentLanguage = language;
};

export const uiLanguage = (): UiLanguage => currentLanguage;

export const uiStrings = (language: UiLanguage = currentLanguage): UiStrings =>
  language === "zh" ? zh : en;
