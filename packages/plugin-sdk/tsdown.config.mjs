// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { defineConfig } from "tsdown";

// `unbundle` keeps one output file per source file. Bundling the entries would
// let a shared module be duplicated across chunks, and the React contexts in
// src/react/_internal.ts must be single instances.
//
// src/_internal is excluded because no entry imports it — its only consumer
// reaches the TypeScript source through a host alias, so building it would ship
// a private module nothing loads.
export default defineConfig({
  entry: ["src/**/*.ts", "!src/**/__tests__/**", "!src/_internal/**"],
  format: ["cjs", "esm"],
  dts: true,
  sourcemap: true,
  clean: true,
  unbundle: true,
  outDir: "dist",
  // Leave every bare specifier unresolved. `external` is deprecated in tsdown
  // 0.23 and ignored, which lets rolldown walk into dependencies and fail on any
  // CSS it finds there.
  deps: { neverBundle: true },
});
