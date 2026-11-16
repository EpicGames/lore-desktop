// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import config from "@shared/config";
import { generatePath, matchPath } from "react-router-dom";

// Matches any in-repo route, not just a specific sub-route — end: false so
// it keys off the layout path and ignores whatever follows it.
export const matchRepositoryPath = (pathName: string) =>
  matchPath(
    { path: config.paths.frontend.repository, end: false },
    pathName || ""
  );

export const matchFileBrowserPath = (pathName: string) =>
  matchPath(
    { path: config.paths.frontend.repositoryFilesBrowser, end: true },
    pathName || ""
  );

export const matchConflictsFlowPath = (pathName: string) =>
  matchPath(
    { path: config.paths.frontend.repositoryConflicts, end: true },
    pathName || ""
  );

export const matchSubmitFlowPath = (pathName: string) =>
  matchPath(
    { path: config.paths.frontend.repositorySubmitFlow, end: true },
    pathName || ""
  );

export const matchRevisionsPath = (pathName: string) =>
  matchPath(
    { path: config.paths.frontend.repositoryRevisions, end: true },
    pathName || ""
  );

export const matchPluginPagePath = (pathName: string) =>
  matchPath(
    { path: config.paths.frontend.repositoryPluginPage, end: true },
    pathName || ""
  );

export const buildFileBrowserUrl = (
  repositoryId: string,
  hashOrBranch: string,
  path = ""
) => {
  const url = generatePath(config.paths.frontend.repositoryFilesBrowser, {
    repositoryId: encodeURIComponent(repositoryId),
    hashOrBranch: encodeURIComponent(hashOrBranch),
    "*": encodeURIComponent(path),
  });

  return url;
};

export const buildSubmitFlowUrl = (repositoryId: string, path = "") => {
  const url = generatePath(config.paths.frontend.repositorySubmitFlow, {
    repositoryId: encodeURIComponent(repositoryId),
    "*": encodeURIComponent(path),
  });

  return url;
};

export const buildConflictsUrl = (repositoryId: string, path = "") => {
  const url = generatePath(config.paths.frontend.repositoryConflicts, {
    repositoryId: encodeURIComponent(repositoryId),
    "*": encodeURIComponent(path),
  });

  return url;
};

export const buildRevisionsUrl = (repositoryId: string) => {
  const url = generatePath(config.paths.frontend.repositoryRevisions, {
    repositoryId: encodeURIComponent(repositoryId),
  });

  return url;
};

export const buildBranchesUrl = (repositoryId: string) => {
  const url = generatePath(config.paths.frontend.repositoryBranches, {
    repositoryId: encodeURIComponent(repositoryId),
  });

  return url;
};

export const buildPluginPageUrl = (
  repositoryId: string,
  pluginId: string,
  pageId: string
) => {
  // `generatePath` encodes param values itself; passing pre-encoded values
  // would double-encode `@` and `/` and break round-tripping through
  // `useParams` + decodeURIComponent. Pass raw values and let the router
  // encode; consumers decode once via `useParams`.
  return generatePath(config.paths.frontend.repositoryPluginPage, {
    repositoryId,
    pluginId,
    pageId,
  });
};

export const buildBranchCreateUrl = (
  repositoryId: string,
  baseBranch?: string
) => {
  const url = generatePath(config.paths.frontend.createBranchFromBranch, {
    repositoryId: encodeURIComponent(repositoryId),
    branchBaseName: baseBranch ? encodeURIComponent(baseBranch) : "",
  });

  return url;
};

export const buildRemoteRepositoriesUrl = (serverName: string) =>
  generatePath(config.paths.frontend.repositoriesRemote, {
    remoteName: encodeURIComponent(serverName),
  });

export const buildLocalRepositoriesByRepoIdUrl = (repositoryId: string) =>
  `${config.paths.frontend.repositoriesLocal}?repoId=${encodeURIComponent(
    repositoryId
  )}`;

export const buildRemoteRepositoryUrl = (serverUrl: string, repoName: string) =>
  `${serverUrl.replace(/\/$/, "")}/${repoName}`;

export const buildRemoteRepositoryUrlWithOrg = (
  serverUrl: string,
  orgName: string,
  repoName: string
) => `${serverUrl.replace(/\/$/, "")}/${orgName}/${repoName}`;

export const buildLocalClonePath = (localPath: string, repoName: string) =>
  `${localPath.replace(/\/$/, "")}/${repoName}`;

export const safeDecode = (value: string | undefined) => {
  if (!value) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

// Extracts relative path by removing the base path prefix
export const getRelativePath = (fullPath: string, basePath: string): string => {
  if (!fullPath.startsWith(basePath)) {
    return fullPath;
  }
  const relativePath = fullPath.slice(basePath.length);
  return relativePath.startsWith("/") ? relativePath.slice(1) : relativePath;
};
