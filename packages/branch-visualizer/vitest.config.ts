// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    react({
      jsxImportSource: "@emotion/react",
      babel: { plugins: ["@emotion/babel-plugin"] },
    }),
  ],
  server: {
    watch: {
      ignored: ["**/coverage/**"],
    },
  },
  test: {
    dir: "./src",
    environment: "jsdom",
    server: {
      deps: {
        inline: [/@epicgames\/eds-react/],
      },
    },
    globals: true,
    restoreMocks: true,
    sequence: {
      shuffle: true,
    },
    coverage: {
      enabled: true,
      include: ["src/**"],
    },
  },
});
