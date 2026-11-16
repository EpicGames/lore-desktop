// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hydrateState } from "../actions/hydrateState";
import { loreLoadRepository } from "../actions/loreLoadRepository";
import { loreResolveRepositoryCreator } from "../actions/loreResolveRepositoryCreator";
import { setRepositoryCreatorInfo } from "../slices/repositoriesSlice";

import type { AppDispatch, RootState } from "../store";
import type { Middleware, MiddlewareAPI } from "@reduxjs/toolkit";

// Backfills creatorUsername for loaded repos (on load + hydrate) so Personal
// grouping covers all creators. One resolve per repo; deduped while in flight.
const inFlight = new Set<string>();

export const repositoryCreatorResolverMiddleware: Middleware =
  (storeApi: MiddlewareAPI<AppDispatch, RootState>) =>
  (next) =>
  (unknownAction) => {
    next(unknownAction);

    if (
      !hydrateState.match(unknownAction) &&
      !loreLoadRepository.fulfilled.match(unknownAction)
    ) {
      return;
    }

    const state = storeApi.getState();
    for (const key of Object.keys(state.repositories.list)) {
      const repo = state.repositories.list[key];
      // Local-only repos are already Personal; repos without an org can't be
      // personal; skip anything already resolved or in flight.
      if (
        !repo ||
        repo.isLocalOnly ||
        !repo.orgName ||
        repo.creatorUsername !== undefined ||
        inFlight.has(key)
      ) {
        continue;
      }

      inFlight.add(key);
      storeApi
        .dispatch(
          loreResolveRepositoryCreator({
            repositoryPath: repo.repositoryPath,
            creator: repo.creator,
          })
        )
        .unwrap()
        .then((info) => {
          storeApi.dispatch(
            setRepositoryCreatorInfo({
              key,
              creator: info.creator ?? undefined,
              // "" marks "resolved, no match" so we don't retry forever.
              creatorUsername: info.creatorUsername ?? "",
            })
          );
        })
        .catch(() => {})
        .finally(() => inFlight.delete(key));
    }
  };
