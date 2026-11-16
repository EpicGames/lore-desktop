// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  expandDeduped,
  walkDependencies,
} from "../lib/shippedDependencies.mjs";

// The shape `pnpm list --json` gives when debug is first listed under a
// subtree the walk skips and only as a `deduped` stub where it ships.
const pnpmTree = () => [
  {
    name: "app",
    dependencies: {
      installer: {
        version: "1.0.0",
        dependencies: {
          debug: {
            version: "4.4.3",
            dependencies: { ms: { version: "2.1.3" } },
          },
        },
      },
      updater: {
        version: "6.0.0",
        dependencies: {
          debug: {
            version: "4.4.3",
            deduped: true,
            dedupedDependenciesCount: 1,
          },
        },
      },
    },
  },
];

const shippedNames = (projects: ReturnType<typeof pnpmTree>) => {
  const opts = {
    ignoredDeps: ["installer"],
    ignoredPrefixes: [],
    alwaysInclude: [],
    traverseIgnored: false,
    backfill: false,
  };
  const cache = walkDependencies(projects[0].dependencies, opts);
  return Object.keys(cache).sort();
};

describe("expandDeduped", () => {
  it("gives a deduped stub the children of its full listing", () => {
    const [app] = expandDeduped(pnpmTree());
    expect(app.dependencies.updater.dependencies.debug.dependencies).toEqual({
      ms: { version: "2.1.3" },
    });
  });

  it("lets the walk reach a child listed only under a skipped subtree", () => {
    expect(shippedNames(pnpmTree())).not.toContain("ms@2.1.3");
    expect(shippedNames(expandDeduped(pnpmTree()))).toEqual([
      "debug@4.4.3",
      "ms@2.1.3",
      "updater@6.0.0",
    ]);
  });

  it("leaves a stub alone when no full listing exists", () => {
    const projects = [
      {
        name: "app",
        dependencies: { leaf: { version: "1.0.0", deduped: true } },
      },
    ];
    expect(expandDeduped(projects)[0].dependencies.leaf).toEqual({
      version: "1.0.0",
      deduped: true,
    });
  });
});
