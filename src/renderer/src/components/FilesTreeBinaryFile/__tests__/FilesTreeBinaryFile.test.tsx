// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import i18n from "@renderer/utils/i18n";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FilesTreeBinaryFile } from "../FilesTreeBinaryFile";

import type { FilesTreeFile } from "@renderer/state/selectors/lastLoadedRepositoryFileTreeSelectedFileSelector";

const baseFile: FilesTreeFile = {
  path: "/Content/Mesh.uasset",
  revision: "rev",
  content: new ArrayBuffer(0),
  parsedDiff: null,
  rows: [],
  rowsCount: 0,
  isBinary: true,
  byteLength: 300 * 1024 * 1024,
};

const renderFile = (filePath: string, file: FilesTreeFile) =>
  render(
    <I18nextProvider i18n={i18n}>
      <FilesTreeBinaryFile filePath={filePath} file={file} />
    </I18nextProvider>
  );

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:thumbnail");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("FilesTreeBinaryFile", () => {
  it("renders the main-parsed preview without any asset content", () => {
    renderFile("/Content/Mesh.uasset", {
      ...baseFile,
      uassetPreview: {
        metadata: [{ key: "AssetClass", value: "StaticMesh" }],
        thumbnail: { mime: "image/png", data: new ArrayBuffer(8) },
      },
    });

    expect(screen.getByText("StaticMesh")).toBeTruthy();
    expect(screen.getByRole("img").getAttribute("src")).toBe("blob:thumbnail");
    expect(screen.queryByTestId("preview-unsupported-icon")).toBeNull();
  });

  it("falls back to the size-only view when no preview was parsed", () => {
    renderFile("/Content/Mesh.uasset", { ...baseFile, uassetPreview: null });

    expect(
      screen.getByText("Preview is not supported for this file type")
    ).toBeTruthy();
    expect(screen.getByText("UASSET file, 307200 KB")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it.each([
    ["/media/clip.mp4", "MP4 file, 2 KB"],
    ["/docs/spec.pdf", "PDF file, 2 KB"],
    ["/v1.2/payload", "2 KB"],
  ])("shows %s as a type without preview support", (filePath, details) => {
    renderFile(filePath, { ...baseFile, path: filePath, byteLength: 2048 });

    expect(
      screen.getByText("Preview is not supported for this file type")
    ).toBeTruthy();
    expect(screen.getByText(details)).toBeTruthy();
    const icon = screen.getByTestId("preview-unsupported-icon");
    expect(icon.getAttribute("aria-hidden")).toBe("true");
  });

  it("omits the size when it is unknown, as for a deleted file", () => {
    renderFile("/media/clip.mp4", { ...baseFile, byteLength: 0 });

    expect(screen.getByText("MP4 file")).toBeTruthy();
  });

  it("says a file is too large to preview rather than unsupported", () => {
    renderFile("/Logs/huge.log", {
      ...baseFile,
      path: "/Logs/huge.log",
      isTooLargeToPreview: true,
    });

    expect(
      screen.getByText(i18n.t("filesTree.files.too-large-to-preview"))
    ).toBeTruthy();
    expect(
      screen.queryByText(i18n.t("filesTree.files.preview-not-supported"))
    ).toBeNull();
  });
});
