// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Native menus and dialogs live in main, which has no i18next instance, so the
// handful of strings the OS renders for us come from this table instead. Keys
// mirror the renderer's translation file where the two describe the same thing.
export type UiLanguage = "en" | "zh" | "ja" | "ko";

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

const ja: UiStrings = {
  menu: {
    file: "ファイル",
    edit: "編集",
    view: "表示",
    window: "ウィンドウ",
    help: "ヘルプ",
    open: "開く…",
    openRecent: "最近使った項目を開く",
    clearRecent: "最近のプロジェクトを消去",
    aboutApp: "Lore Desktop について",
    discord: "Discord に参加",
    privacyPolicy: "プライバシーポリシー",
  },
  aboutWindow: {
    title: "Lore Desktop について",
    version: (version) => `バージョン ${version}`,
    privacyPolicy: "プライバシーポリシー",
  },
  openFolder: {
    title: "フォルダーを開く",
    button: "開く",
  },
  addRepository: {
    title: "リポジトリを追加",
    message: (path) =>
      `${path} を Lore Desktop の既知のリポジトリに追加しますか？`,
    detail:
      "Lore Desktop は、リポジトリであると認識しているフォルダーのみを開いたり削除したりします。心当たりのあるフォルダーのみ追加してください。",
    add: "リポジトリを追加",
    cancel: "キャンセル",
  },
  confirmRepositoryLocation: {
    title: "リポジトリの場所を確認",
    message: (path) => `${path} にリポジトリを作成しますか？`,
    detail:
      "この場所は「参照」で選ばれていません。ご自身で入力した場合にのみ続行してください。",
    continue: "続行",
    cancel: "キャンセル",
  },
  pickRepository: {
    title: "既存のリポジトリを追加",
    button: "リポジトリを追加",
  },
  pickNewRepositoryLocation: {
    title: "リポジトリの作成場所を選択",
    button: "選択",
  },
  chooseSharedStoreFolder: {
    title: "共有ストアのフォルダーを選択",
    button: "選択",
  },
  openFile: {
    title: "ファイルを開く",
  },
  openViewFile: {
    title: "ビューファイルを読み込む",
    viewFiles: "ビューファイル",
    allFiles: "すべてのファイル",
  },
  openWith: {
    title: "アプリで開く",
    button: "開く",
    applications: "アプリケーション",
  },
  installPlugin: {
    title: "プラグインをインストール",
    install: "インストール",
    replace: "置き換え",
    installMessage: (id, version) =>
      `${id} ${version} をインストールしますか？`,
    replaceMessage: (id, existingVersion, version) =>
      `${id} ${existingVersion} をバージョン ${version} に置き換えますか？`,
    from: (zipName, runsCode) => `${zipName} から。${runsCode}`,
    runsCode:
      "プラグインはリポジトリにアクセスできる状態で Lore Desktop 内のコードを実行します。このプラグインの入手元を信頼できる場合にのみ続行してください。",
    cancel: "キャンセル",
  },
  shareDiagnostics: {
    title: "Lore Desktop",
    message: "診断情報を Epic と共有しますか？",
    detail:
      "Lore Desktop は Lore コマンドの実行時間を送信します。ファイル名、パス、ブランチ名、コミットメッセージは含まれません。",
    share: "診断情報を共有",
    dontShare: "共有しない",
  },
  downloadDestination: {
    title: "保存先フォルダーを選択",
  },
  deleteRepository: {
    title: "リポジトリを削除",
    message: (path, trash) => `${path} を${trash}に移動しますか？`,
    moveToTrash: (trash) => `${trash}に移動`,
    cancel: "キャンセル",
    uncheckable:
      "Lore Desktop はこのリポジトリの未コミットの変更を確認できませんでした。",
    noChanges: "未コミットの変更はありません。",
    uncommitted: (count, trash) =>
      `${count} 件の未コミットの変更があり、リポジトリと一緒に${trash}に移動します。`,
  },
  performanceSettings: {
    title: "Lore Desktop",
    message: "Lore のパフォーマンス設定を更新しますか？",
    detail: (change) => `Lore Desktop は${change}します。`,
    apply: "変更を適用",
    cancel: "キャンセル",
    changeService: (on) =>
      on
        ? "Lore バックグラウンドサービスを有効にして開始"
        : "Lore バックグラウンドサービスを無効にして停止",
    changeSharedStore: (on) =>
      on
        ? "新しいクローンに共有ストアを使用"
        : "新しいクローンに共有ストアを使用しない",
    resetSharedStore: "共有ストアのフォルダーをシステムの既定に戻す",
    join: "、および",
  },
};

const ko: UiStrings = {
  menu: {
    file: "파일",
    edit: "편집",
    view: "보기",
    window: "창",
    help: "도움말",
    open: "열기...",
    openRecent: "최근 항목 열기",
    clearRecent: "최근 프로젝트 지우기",
    aboutApp: "Lore Desktop 정보",
    discord: "Discord 참여하기",
    privacyPolicy: "개인정보 처리방침",
  },
  aboutWindow: {
    title: "Lore Desktop 정보",
    version: (version) => `버전 ${version}`,
    privacyPolicy: "개인정보 처리방침",
  },
  openFolder: {
    title: "폴더 열기",
    button: "열기",
  },
  addRepository: {
    title: "저장소 추가",
    message: (path) =>
      `${path}을(를) Lore Desktop의 알려진 저장소에 추가할까요?`,
    detail:
      "Lore Desktop은 리포지토리로 인식하는 폴더만 열거나 삭제합니다. 확실한 폴더만 추가하세요.",
    add: "저장소 추가",
    cancel: "취소",
  },
  confirmRepositoryLocation: {
    title: "저장소 위치 확인",
    message: (path) => `${path}에 저장소를 만들까요?`,
    detail:
      "이 위치는 '찾아보기'로 선택되지 않았습니다. 직접 입력한 경우에만 계속하세요.",
    continue: "계속",
    cancel: "취소",
  },
  pickRepository: {
    title: "기존 저장소 추가",
    button: "저장소 추가",
  },
  pickNewRepositoryLocation: {
    title: "저장소를 만들 위치 선택",
    button: "선택",
  },
  chooseSharedStoreFolder: {
    title: "공유 저장소 폴더 선택",
    button: "선택",
  },
  openFile: {
    title: "파일 열기",
  },
  openViewFile: {
    title: "뷰 파일 불러오기",
    viewFiles: "뷰 파일",
    allFiles: "모든 파일",
  },
  openWith: {
    title: "다른 앱으로 열기",
    button: "열기",
    applications: "응용 프로그램",
  },
  installPlugin: {
    title: "플러그인 설치",
    install: "설치",
    replace: "바꾸기",
    installMessage: (id, version) => `${id} ${version}을(를) 설치할까요?`,
    replaceMessage: (id, existingVersion, version) =>
      `${id} ${existingVersion}을(를) 버전 ${version}(으)로 바꿀까요?`,
    from: (zipName, runsCode) => `${zipName}에서. ${runsCode}`,
    runsCode:
      "플러그인은 저장소에 접근할 수 있는 상태로 Lore Desktop 내에서 코드를 실행합니다. 이 플러그인의 출처를 신뢰하는 경우에만 계속하세요.",
    cancel: "취소",
  },
  shareDiagnostics: {
    title: "Lore Desktop",
    message: "진단 데이터를 Epic과 공유할까요?",
    detail:
      "Lore Desktop은 Lore 명령의 실행 시간을 보냅니다. 파일 이름, 경로, 브랜치 이름, 커밋 메시지는 포함되지 않습니다.",
    share: "진단 데이터 공유",
    dontShare: "공유 안 함",
  },
  downloadDestination: {
    title: "대상 폴더 선택",
  },
  deleteRepository: {
    title: "저장소 삭제",
    message: (path, trash) => `${path}을(를) ${trash}(으)로 이동할까요?`,
    moveToTrash: (trash) => `${trash}(으)로 이동`,
    cancel: "취소",
    uncheckable:
      "Lore Desktop이 이 저장소의 커밋되지 않은 변경 사항을 확인할 수 없습니다.",
    noChanges: "커밋되지 않은 변경 사항이 없습니다.",
    uncommitted: (count, trash) =>
      `커밋되지 않은 변경 사항이 ${count}건 있으며, 저장소와 함께 ${trash}(으)로 이동합니다.`,
  },
  performanceSettings: {
    title: "Lore Desktop",
    message: "Lore 성능 설정을 업데이트할까요?",
    detail: (change) => `Lore Desktop이(가) ${change}합니다.`,
    apply: "변경 적용",
    cancel: "취소",
    changeService: (on) =>
      on
        ? "Lore 백그라운드 서비스를 사용 설정하고 시작"
        : "Lore 백그라운드 서비스를 사용 중지하고 중지",
    changeSharedStore: (on) =>
      on
        ? "새 복제본에 공유 저장소를 사용"
        : "새 복제본에 공유 저장소를 사용하지 않음",
    resetSharedStore: "공유 저장소 폴더를 시스템 기본값으로 재설정",
    join: " 및 ",
  },
};

// The mock in unit tests replaces the electron module with just the dialog
// functions, so this module must not import from electron: the language is
// pushed in once by src/main/index.ts after `app` is ready. Until then, and in
// tests, the strings stay English.
export const uiLanguageFromLocale = (locale: string): UiLanguage => {
  const tag = locale.toLowerCase();
  if (tag.startsWith("zh")) return "zh";
  if (tag.startsWith("ja")) return "ja";
  if (tag.startsWith("ko")) return "ko";
  return "en";
};

let currentLanguage: UiLanguage = "en";

export const setUiLanguage = (language: UiLanguage): void => {
  currentLanguage = language;
};

export const uiLanguage = (): UiLanguage => currentLanguage;

const tables: Record<UiLanguage, UiStrings> = { en, zh, ja, ko };

export const uiStrings = (language: UiLanguage = currentLanguage): UiStrings =>
  tables[language];
