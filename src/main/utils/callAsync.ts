// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export const callAsync = (
  method: (...args: unknown[]) => void,
  args: unknown[] = []
) =>
  new Promise((resolve, reject) => {
    try {
      const result = method.apply(method, args);
      resolve(result);
    } catch (_e) {
      reject();
    }
  });
