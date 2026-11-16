// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Rewrites `@epicgames/eds-react/icons/<Name>` in plugin bundles to a named
// import off the already-externalized `@epicgames/eds-react` barrel.
// Externalizing each subpath instead needs a host import-map entry per icon
// (only a source scan supplies those, so unscanned icons failed at runtime);
// bundling instead duplicates the Icon wrapper, emits CSS nothing links, and
// pins the copy to one EDS version (`--eds_350_*`).

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Plugin } from "esbuild";

// Matches the bare `@epicgames/eds-react/icons` too so it can be rejected: EDS
// resolves it to a non-externalized `dist/icons/index.js`, inlining all ~1000
// icons.
const ICON_SPECIFIER_RE = /^@epicgames\/eds-react\/icons(?:\/(.*))?$/;
const ICON_NAME_RE = /^[A-Za-z0-9]+$/;
const NAMESPACE = "eds-icon-barrel";

const SDK_PACKAGE_NAME = "@lore-vcs/desktop-plugins-sdk";

function packageNameAt(dir: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(
      readFileSync(join(dir, "package.json"), "utf-8")
    );
    const name = (parsed as { name?: unknown }).name;
    return typeof name === "string" ? name : undefined;
  } catch {
    return undefined;
  }
}

// Derived from the running module rather than a fixed path: the CLI executes
// from wherever the SDK was installed, and its install is the second place
// worth searching for a host-provided package after the plugin being built.
export function sdkPackageDir(): string | undefined {
  let dir = dirname(fileURLToPath(import.meta.url));

  for (;;) {
    if (packageNameAt(dir) === SDK_PACKAGE_NAME) return dir;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

// Caches are per-plugin-instance, not module-level: one process may build
// several plugin directories, each resolving EDS somewhere else.
// `onUnverified` fires for each icon emitted without a barrel check, so the
// caller can tell the author which names it had to take on trust.
export function edsIconBarrelPlugin(
  searchFrom: readonly string[],
  onUnverified: (icon: string) => void = () => {}
): Plugin {
  let edsRootCache: string | null | undefined;
  let barrelSourceCache: string | null | undefined;

  // Walked rather than resolved: EDS's exports map has no "require" condition
  // (require.resolve throws) and `import.meta.resolve` is undefined under
  // vitest.
  function edsRoot(): string | null {
    if (edsRootCache !== undefined) return edsRootCache;

    for (const start of searchFrom) {
      let dir = start;
      for (;;) {
        const candidate = join(dir, "node_modules", "@epicgames", "eds-react");
        if (existsSync(join(candidate, "dist", "icons"))) {
          edsRootCache = candidate;
          return edsRootCache;
        }
        const parent = dirname(dir);
        if (parent === dir) break;
        dir = parent;
      }
    }

    edsRootCache = null;
    return edsRootCache;
  }

  // Checks the barrel re-exports the icon rather than that its file exists:
  // `dist/icons/index.js` exists but is not exported, so a file check would
  // accept `icons/index` and emit a shim resolving to `undefined`.
  function barrelReExports(iconName: string): boolean {
    const root = edsRoot();
    if (root === null) return false;

    if (barrelSourceCache === undefined) {
      try {
        barrelSourceCache = readFileSync(
          join(root, "dist", "index.js"),
          "utf-8"
        );
      } catch {
        barrelSourceCache = null;
      }
    }

    if (barrelSourceCache === null) return false;
    return barrelSourceCache.includes(`./icons/${iconName}.js`);
  }

  function edsVersion(): string {
    const root = edsRoot();
    if (root === null) return "unknown version";
    try {
      return JSON.parse(readFileSync(join(root, "package.json"), "utf-8"))
        .version;
    } catch {
      return "unknown version";
    }
  }

  return {
    name: "eds-icon-barrel",
    setup(build) {
      build.onResolve({ filter: ICON_SPECIFIER_RE }, (args) => {
        const iconName = ICON_SPECIFIER_RE.exec(args.path)?.[1];
        if (iconName === undefined || !ICON_NAME_RE.test(iconName)) {
          return {
            errors: [
              {
                text: `Unsupported EDS icon specifier "${args.path}". Use "@epicgames/eds-react/icons/<IconName>" with a single icon name, or import the icon from the "@epicgames/eds-react" barrel.`,
              },
            ],
          };
        }
        return { path: iconName, namespace: NAMESPACE };
      });

      // A typo would otherwise resolve to `undefined` and fail as an invalid
      // React element on first render, in a build with no openable console.
      //
      // Verification is best-effort because `@epicgames/eds-react` is
      // host-provided and externalized: an out-of-tree plugin usually has no
      // copy on disk to check the name against, and refusing to build there
      // would be wrong. A wrong name then fails at link time in the host, so
      // the caller is told.
      build.onLoad({ filter: /.*/, namespace: NAMESPACE }, ({ path: icon }) => {
        if (edsRoot() === null) {
          onUnverified(icon);
        } else if (!barrelReExports(icon)) {
          return {
            errors: [
              {
                text: `"${icon}" is not an icon in @epicgames/eds-react ${edsVersion()}.`,
              },
            ],
          };
        }

        // EDS's per-icon modules export both ways, so mirror that.
        return {
          contents: `export { ${icon} as default, ${icon} } from "@epicgames/eds-react";\n`,
          loader: "js",
        };
      });
    },
  };
}
