// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreFileAction } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { filesTreeLoadFile } from "@renderer/state/actions/filesTreeLoadFile";
import { loreLoadRepository } from "@renderer/state/actions/loreLoadRepository";
import branchesReducer from "@renderer/state/slices/branchesSlice";
import filesTreeReducer from "@renderer/state/slices/filesTreeSlice";
import repositoriesReducer from "@renderer/state/slices/repositoriesSlice";
import submitFlowReducer from "@renderer/state/slices/submitFlowSlice";
import i18n from "@renderer/utils/i18n";
import { buildFileBrowserUrl } from "@renderer/utils/urlHelpers";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { Provider } from "react-redux";
import { describe, expect, it } from "vitest";

import { FilesTreeFileConnected } from "../FilesTreeFileConnected";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";
import type { FsFile } from "@shared/fs";

const REPO_ID = "repo-1";
const REPO_PATH = "/repos/preview";
const REVISION = "rev-1";
const FILE_PATH = "media/clip.mp4";

const repository = {
  id: REPO_ID,
  repositoryPath: REPO_PATH,
  repositoryName: "preview",
  statusRevision: {
    repository: REPO_ID,
    branch: "b1",
    branchName: "main",
    revision: REVISION,
    revisionNumber: 1,
    revisionLocal: REVISION,
    revisionLocalNumber: 1,
  },
  statusFiles: [
    {
      path: FILE_PATH,
      size: 0,
      action: LoreFileAction.DELETE,
      type: 1,
      flagStaged: 0,
      flagConflict: 0,
      flagDirty: 1,
      fromPath: "",
    },
  ],
  ignoredPaths: [],
  orgName: null,
  serverUrl: null,
} as unknown as SliceRepository;

// What LOAD_REPOSITORY_FILE returns for a file missing on disk (fs.ts catch).
const missingOnDisk = {
  content: "",
  byteLength: 0,
  isBinary: false,
} as unknown as FsFile;

const binaryPatch =
  "--- a/file\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-\0\0\0\u0018ftypmp42\n-\0\0\u0001moov\n";

const renderDeletedBinary = () => {
  const pathname = buildFileBrowserUrl(REPO_ID, "main", FILE_PATH);
  const store = configureStore({
    reducer: {
      repositories: repositoriesReducer,
      filesTree: filesTreeReducer,
      submitFlow: submitFlowReducer,
      branches: branchesReducer,
      router: () => ({ location: { pathname } }),
    },
    middleware: (getDefault) =>
      getDefault({ serializableCheck: false, immutableCheck: false }),
  });

  store.dispatch(
    loreLoadRepository.fulfilled(repository, "load", { path: REPO_PATH })
  );
  const loadArgs = {
    hashId: REVISION,
    path: `/${FILE_PATH}`,
    repositoryPath: REPO_PATH,
  };
  store.dispatch(filesTreeLoadFile.pending("file", loadArgs));
  store.dispatch(
    filesTreeLoadFile.fulfilled(
      {
        file: missingOnDisk,
        fileDiffData: {
          path: FILE_PATH,
          patch: binaryPatch,
          action: LoreFileAction.DELETE,
        },
        metadata: null,
      },
      "file",
      loadArgs
    )
  );

  return render(
    <Provider store={store}>
      <I18nextProvider i18n={i18n}>
        <FilesTreeFileConnected />
      </I18nextProvider>
    </Provider>
  );
};

describe("FilesTreeFileConnected", () => {
  it("shows the unsupported state for a deleted binary, not the text viewer", () => {
    const { container } = renderDeletedBinary();

    expect(
      screen.getByText("Preview is not supported for this file type")
    ).toBeTruthy();
    expect(screen.getByText("MP4 file")).toBeTruthy();
    expect(
      screen.queryByText(i18n.t("filesTree.files.no-selected"))
    ).toBeNull();
    expect(container.textContent).not.toContain("ftypmp42");
  });
});
