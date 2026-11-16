// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export function removeTempFiles(relativePaths: string[]): Promise<void[]> {
  return Promise.all(
    relativePaths.map((relativePath) => {
      const ipcPath = relativePath.startsWith("/")
        ? relativePath
        : `/${relativePath}`;
      return window.api.removeTempFile(ipcPath).catch(() => {});
    })
  );
}
