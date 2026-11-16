// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { isPersonal } from "../../utils/isPersonal";
import { branchListRequested } from "../actions/branchList";
import { userInfoRequested } from "../actions/userInfo";
import { selectBranches } from "../selectors/selectBranches";
import { loreRevisionHistoryBatch } from "../slices/revisionsSlice";

import type { IRevisionMetadata } from "../actions/revisionHistory";
import type { RootState } from "../store";
import type {
  Dispatch,
  MiddlewareAPI,
  ThunkMiddleware,
} from "@reduxjs/toolkit";

const AUTHOR_METADATA_KEYS: (keyof IRevisionMetadata & `${string}-by`)[] = [
  "committed-by",
  "created-by",
  "reviewed-by",
  "merged-by",
];

export const createUserResolutionMiddleware =
  (): ThunkMiddleware<RootState> =>
  (storeApi: MiddlewareAPI<Dispatch, RootState>) => {
    const requestedUserIds: Set<string> = new Set();

    return (next) => (action) => {
      const preState = storeApi.getState();
      const result = next(action);

      if (branchListRequested.match(action)) {
        requestedUserIds.clear();
        return result;
      }

      const postState = storeApi.getState();
      const missingUserIds = new Set<string>();
      const collect = (userId: string | undefined) => {
        if (!userId) return;
        if (postState.usersSlice.list[userId]) return;
        if (requestedUserIds.has(userId)) return;
        missingUserIds.add(userId);
      };

      if (loreRevisionHistoryBatch.match(action)) {
        for (const { metadata } of action.payload.entries) {
          for (const key of AUTHOR_METADATA_KEYS) {
            collect(metadata?.[key]);
          }
        }
      }

      const branchInputsChanged =
        preState.branchesSlice.list !== postState.branchesSlice.list ||
        preState.usersSlice.currentUserId !==
          postState.usersSlice.currentUserId ||
        preState.filtersSlice !== postState.filtersSlice;
      if (branchInputsChanged) {
        for (const branch of selectBranches(postState)) {
          if (isPersonal(branch)) collect(branch.creator);
        }
      }

      if (missingUserIds.size === 0) return result;

      for (const id of missingUserIds) {
        requestedUserIds.add(id);
      }
      storeApi.dispatch(
        userInfoRequested({ userIds: Array.from(missingUserIds) })
      );

      return result;
    };
  };
