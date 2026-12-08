// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

const config = {
  urls: {
    privacyPolicy: "https://legal.epicgames.com/epicgames/privacy-policy",
    discord: "https://discord.gg/E4SFJKRPbg",
    diagnosticsData:
      "https://epicgames.github.io/lore-desktop/explanation/diagnostics-data/",
  },
  paths: {
    frontend: {
      root: "/",
      landing: "/landing",
      repositories: "/repositories",
      repositoriesLocal: "/repositories/local",
      repositoriesLocalOrg: "/repositories/local/:orgName",
      repositoriesRemoteBase: "/repositories/remote",
      repositoriesRemote: "/repositories/remote/:remoteName",
      repository: "/repository/:repositoryId",
      repositoryFilesBrowser:
        "/repository/:repositoryId/files-browser/tree/:hashOrBranch/*",
      repositorySubmitFlow: "/repository/:repositoryId/submit-flow/*",
      repositoryConflicts: "/repository/:repositoryId/conflicts/*",
      repositoryBranches: "/repository/:repositoryId/branches",
      repositoryRevisions: "/repository/:repositoryId/revisions",
      repositoryPluginPage: "/repository/:repositoryId/page/:pluginId/:pageId",
      createBranch: "new/*",
      createBranchFromBranch:
        "/repository/:repositoryId/branches/new/:branchBaseName",
      error: "/error",
      notFound: "/notfound",
      login: "/login",
    },
  },
  highlightedFilesCache: 50,
  consoleHeightMinimized: 32,
  consoleHeightMaximized: 200,
  reduxDevTools: true,
  consoleMaxCommands: 200,
};

export default config;
