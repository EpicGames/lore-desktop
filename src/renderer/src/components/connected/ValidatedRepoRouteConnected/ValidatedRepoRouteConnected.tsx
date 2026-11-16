// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lastLoadedRepositoryIdSelector } from "@renderer/state/selectors/lastLoadedRepositorySelector";
import config from "@shared/config";
import { Navigate } from "react-router-dom";

import { useAppSelector } from "../../../state/hooks";

import type { PropsWithChildren } from "react";

export const ValidatedRepoRouteConnected = ({
  children,
}: PropsWithChildren<unknown>) => {
  const repositoryId = useAppSelector(lastLoadedRepositoryIdSelector);

  if (!repositoryId) {
    return <Navigate to={config.paths.frontend.login} replace={true} />;
  }

  return children;
};
