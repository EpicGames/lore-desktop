// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The shared out-of-tree plugin fixture for the build and dev suites.

import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { vi } from "vitest";

export const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../.."
);

export const REPO_NODE_MODULES = path.resolve(
  PACKAGE_ROOT,
  "../../node_modules"
);

export const LOCAL_HELPER_MARKER = "fixture-local-helper-marker";

// Only in the page body, so finding it in dist/renderer.js means the page was
// inlined into the entry instead of being split into its own chunk.
export const PAGE_BODY_MARKER = "fixture-page-body-marker";

export const FIXTURE_PACKAGE_JSON = `${JSON.stringify(
  {
    name: "@acme/fixture",
    version: "1.2.3",
    engines: { lore: ">=0.9.0-0 <1.0.0" },
    plugin: {
      main: "dist/main.js",
      renderer: "dist/renderer.js",
      access: [],
    },
  },
  null,
  2
)}\n`;

export const MAIN_TS = `import { definePluginMain } from "@lore-vcs/desktop-plugins-sdk";
import { PLUGIN_NAME_PATTERN } from "@lore-vcs/desktop-plugins-sdk/manifest";
import { app } from "electron";
import nodePath from "node:path";

import { MARKER } from "./util";

export default definePluginMain(() => ({
  register() {
    return undefined;
  },
  activate(ctx) {
    ctx.log.info(
      \`\${MARKER}\${nodePath.sep}\${app.getVersion()}\${PLUGIN_NAME_PATTERN.source}\`
    );
  },
  deactivate() {},
}));
`;

export const UTIL_TS = `export const MARKER = "${LOCAL_HELPER_MARKER}";\n`;

// The lazySlot is what a real renderer entry registers its page body with: a
// dynamic import of a src/pages module, which the build has to emit as a chunk
// rather than inline here.
export const RENDERER_TSX = `import PlusIcon from "@epicgames/eds-react/icons/PlusIcon";
import { lazySlot } from "@lore-vcs/desktop-plugins-sdk";
import { useBridge } from "@lore-vcs/desktop-plugins-sdk/react";
import { useState } from "react";

export const HomePage = lazySlot(() => import("./pages/home"));

export default function FixtureRenderer() {
  const [count] = useState(0);
  const bridge = useBridge();
  return (
    <span data-count={count} data-bridge={String(Boolean(bridge))}>
      <PlusIcon />
    </span>
  );
}
`;

export const PAGE_TSX = `export default function FixtureHome() {
  return <section>${PAGE_BODY_MARKER}</section>;
}
`;

// The widget tier was removed; its source directory must be ignored.
export const LEGACY_WIDGET_TS = `export const CLOCK = "clock-widget";\n`;

export const PAGE_TEST_TS = `export const SHOULD_NOT_BE_BUNDLED = true;\n`;

export const PAGE_DECLARATION = `export type FixturePageId = string;\n`;

export const SUMMARY_HTML = `<!doctype html><title>fixture summary</title>\n`;

export const VENDOR_HTML = `<!doctype html><title>fixture vendor</title>\n`;

// Mirrors the scaffold's out-of-workspace tsconfig, so the check runs under
// the resolution and strictness a real plugin author would have.
export const TSCONFIG_JSON = `${JSON.stringify(
  {
    compilerOptions: {
      target: "ES2022",
      module: "ESNext",
      moduleResolution: "bundler",
      lib: ["ES2022", "DOM"],
      jsx: "react-jsx",
      types: ["node"],
      noEmit: true,
      strict: true,
      skipLibCheck: true,
      esModuleInterop: true,
      isolatedModules: true,
    },
    include: ["src/**/*"],
    exclude: ["dist", "node_modules"],
  },
  null,
  2
)}\n`;

// Appended to a fixture source to yield exactly one diagnostic, TS2322.
export const WRONG_TYPE_LINE = 'export const WRONG: number = "x";\n';

// Everything the fixture's sources import: the compiler itself, plus the
// typings for react, node, electron and the EDS icon the renderer uses. A
// missing one would fail a type-check case as an unresolved module instead of
// the type error it is about.
export const TYPED_FIXTURE_DEPS = [
  "typescript",
  "react",
  "@types/react",
  "@types/node",
  "electron",
  "@epicgames/eds-react",
];

// A real ts.Program parses lib.es2022/lib.dom, @types/node and the EDS
// typings, which is seconds of work — past vitest's 5s default.
export const TYPECHECK_TIMEOUT_MS = 60_000;

const tempDirs: string[] = [];

export function tempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

// Called from each suite's own afterEach; registering the hook here would
// bind it to whichever file imported the module first.
export function removeTempDirs(): void {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function silenceLog(): void {
  vi.spyOn(console, "log").mockImplementation(() => {});
}

export function captureConsoleError(): () => string {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  return () => spy.mock.calls.map((args) => args.join(" ")).join("\n");
}

export function fixtureFiles(): Record<string, string> {
  return {
    "package.json": FIXTURE_PACKAGE_JSON,
    [path.join("src", "main.ts")]: MAIN_TS,
    [path.join("src", "util.ts")]: UTIL_TS,
    [path.join("src", "renderer.tsx")]: RENDERER_TSX,
    [path.join("src", "pages", "home.tsx")]: PAGE_TSX,
    [path.join("src", "pages", "types.d.ts")]: PAGE_DECLARATION,
    [path.join("src", "pages", "home.test.ts")]: PAGE_TEST_TS,
    [path.join("src", "widgets", "clock.ts")]: LEGACY_WIDGET_TS,
    [path.join("resources", "embedded", "summary.html")]: SUMMARY_HTML,
    [path.join("vendor", "index.html")]: VENDOR_HTML,
  };
}

export function writeFiles(dir: string, files: Record<string, string>): void {
  for (const [relPath, contents] of Object.entries(files)) {
    const absPath = path.join(dir, relPath);
    mkdirSync(path.dirname(absPath), { recursive: true });
    writeFileSync(absPath, contents, "utf8");
  }
}

// The only thing installed in the fixture, which is what proves every other
// specifier the plugin imports is externalized rather than resolved on disk.
export function linkSdk(dir: string): void {
  const scopeDir = path.join(dir, "node_modules", "@lore-vcs");
  mkdirSync(scopeDir, { recursive: true });
  symlinkSync(PACKAGE_ROOT, path.join(scopeDir, "desktop-plugins-sdk"), "dir");
}

export function pluginFixture(
  files: Record<string, string> = fixtureFiles()
): string {
  const dir = tempDir("lore-build-");
  writeFiles(dir, files);
  linkSdk(dir);
  return dir;
}

// dirname covers both `node_modules/<name>` and `node_modules/@scope/<name>`.
export function linkTypedDeps(
  dir: string,
  names: readonly string[] = TYPED_FIXTURE_DEPS
): void {
  for (const name of names) {
    const link = path.join(dir, "node_modules", name);
    mkdirSync(path.dirname(link), { recursive: true });
    symlinkSync(path.join(REPO_NODE_MODULES, name), link, "dir");
  }
}

export function typedFixtureFiles(): Record<string, string> {
  return { ...fixtureFiles(), "tsconfig.json": TSCONFIG_JSON };
}

// The bundling fixture has no tsconfig.json and only the SDK installed, which
// is deliberate; the check needs the opposite, so it gets its own fixture.
export function typedFixture(
  files: Record<string, string> = typedFixtureFiles()
): string {
  const dir = pluginFixture(files);
  linkTypedDeps(dir);
  return dir;
}

export function brokenTypedFiles(relPath: string): Record<string, string> {
  const files = typedFixtureFiles();
  files[relPath] = `${files[relPath]}${WRONG_TYPE_LINE}`;
  return files;
}

// Returns the rejection so its type and message can both be asserted; throws
// loudly on a resolved promise so a silently-succeeding build cannot pass.
export async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }

  throw new Error("expected the promise to reject, but it resolved");
}
