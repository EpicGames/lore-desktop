// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import config from "@shared/config";
import { useMatch } from "react-router-dom";

import { RepositoriesLocal } from "./RepositoriesLocal";
import { RepositoriesRemote } from "./RepositoriesRemote";

export function RepositoriesPage() {
  const isLocalView = useMatch({
    path: config.paths.frontend.repositoriesLocal,
    end: false,
  });
  return isLocalView ? <RepositoriesLocal /> : <RepositoriesRemote />;
}
