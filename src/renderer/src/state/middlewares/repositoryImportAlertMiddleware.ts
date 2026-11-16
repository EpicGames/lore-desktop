// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { type Middleware, type MiddlewareAPI } from "@reduxjs/toolkit";
import i18nInstance from "@renderer/utils/i18n";

import { loreLoadRepository } from "../actions/loreLoadRepository";
import { addAlertBanner } from "../slices/alertBannersSlice";
import { getRepositoryEntryKey } from "../slices/repositoriesSlice";

import type { SliceRepository } from "../slices/repositoriesSlice";
import type { AppDispatch, RootState } from "../store";

const IMPORT_EXISTING_CLONE_ALERT_ID = "import-existing-clone";
const IMPORT_ALREADY_TRACKED_ALERT_ID = "import-already-tracked";
const IMPORT_ALERT_DISMISS_MS = 5000;

// A repo's identity comes from .lore metadata, not the folder name, so a
// copy-pasted folder imports under the original's id and name. Exclude the
// imported entry by list key rather than by comparing paths: the key derives
// from the realpathed path loreLoadRepository wrote the entry under, so
// separator or case differences can't read as a second copy.
const findExistingCloneAtOtherPath = (
  list: RootState["repositories"]["list"],
  imported: SliceRepository,
  importedKey: string
): SliceRepository | undefined =>
  Object.entries(list).find(
    ([key, repo]) => key !== importedKey && repo?.id === imported.id
  )?.[1];

export const repositoryImportAlertMiddleware: Middleware = (
  storeApi: MiddlewareAPI<AppDispatch, RootState>
) => {
  return (next) => (unknownAction) => {
    const loadAction = loreLoadRepository.fulfilled.match(unknownAction)
      ? (unknownAction as ReturnType<typeof loreLoadRepository.fulfilled>)
      : null;
    const imported = loadAction?.meta.arg.isImport ? loadAction.payload : null;
    const importedKey = imported ? getRepositoryEntryKey(imported) : null;

    // Read before next() runs the reducer: an entry already under this key
    // means the folder was tracked before the import, so the reducer only
    // refreshes it and there is nothing added to announce.
    const wasAlreadyTracked =
      !!importedKey && importedKey in storeApi.getState().repositories.list;

    next(unknownAction);

    if (!imported || !importedKey) return;

    if (wasAlreadyTracked) {
      storeApi.dispatch(
        addAlertBanner({
          id: `${IMPORT_ALREADY_TRACKED_ALERT_ID}-${importedKey}`,
          status: "informational",
          message: i18nInstance.t("repositories.importAlreadyTracked.message", {
            repoName: imported.repositoryName,
            path: imported.repositoryPath,
          }),
          autoDismissMs: IMPORT_ALERT_DISMISS_MS,
        })
      );
      return;
    }

    // next() has now run the reducer, so the imported entry is in the list —
    // hence the exclude-by-key in the lookup.
    const existingClone = findExistingCloneAtOtherPath(
      storeApi.getState().repositories.list,
      imported,
      importedKey
    );
    if (!existingClone) return;

    storeApi.dispatch(
      addAlertBanner({
        id: `${IMPORT_EXISTING_CLONE_ALERT_ID}-${importedKey}`,
        status: "informational",
        message: i18nInstance.t("repositories.importExistingClone.message", {
          repoName: imported.repositoryName,
          existingPath: existingClone.repositoryPath,
        }),
        autoDismissMs: IMPORT_ALERT_DISMISS_MS,
      })
    );
  };
};
