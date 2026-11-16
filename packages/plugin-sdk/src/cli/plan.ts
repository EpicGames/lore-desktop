// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The scaffolding CLI's file plan: prompt answers plus the caller-resolved SDK
// range mapped to the files to write. Split from the entry point so it is
// reachable from a test — index.ts calls main() at module scope and cannot be
// imported. Nothing here writes, prompts or exits.

import path from "node:path";

import {
  generateGitignore,
  generatePackageJson,
  generatePnpmWorkspace,
  generateReadme,
  generateTsconfig,
  generateWorkspaceTsconfig,
} from "./manifest";
import { userPluginsDir } from "./target";
import {
  generateContract,
  generateMainTs,
  generatePageComponent,
  generateRendererTs,
  generateSlotComponent,
  pascalIdentifier,
} from "./templates";

import type { SlotTag } from "../slots";
import type { ScaffoldFile } from "./scaffold";
import type { PluginShape } from "./templates";

export interface Answers {
  readonly pluginId: string;
  readonly shape: PluginShape;
  readonly slotTag: SlotTag | undefined;
}

// Set when the plugin is scaffolded inside the Lore Desktop repository.
export interface WorkspacePlacement {
  // POSIX path from the plugin directory to packages/plugins/tsconfig.base.json.
  readonly tsconfigBase: string;
}

export function planFiles(
  answers: Answers,
  name: string,
  sdkDependency: string,
  workspace: WorkspacePlacement | undefined
): ScaffoldFile[] {
  const { pluginId, shape, slotTag } = answers;
  const inWorkspace = workspace !== undefined;
  const hasSlot = slotTag !== undefined;
  const hasPage = shape === "backend + slot + page";

  const files: ScaffoldFile[] = [
    {
      relPath: "package.json",
      contents: generatePackageJson({
        pluginId,
        hasSlot,
        sdkDependency,
        inWorkspace,
      }),
    },
    {
      relPath: "tsconfig.json",
      contents: workspace
        ? generateWorkspaceTsconfig(workspace.tsconfigBase)
        : generateTsconfig(),
    },
    {
      relPath: "README.md",
      contents: generateReadme({
        pluginId,
        shape,
        slotTag,
        inWorkspace,
        pluginsDir: userPluginsDir(),
      }),
    },
    {
      relPath: path.join("src", "contract.ts"),
      contents: generateContract(name),
    },
    { relPath: path.join("src", "main.ts"), contents: generateMainTs(name) },
  ];

  // Out of tree only: pnpm takes the nearest pnpm-workspace.yaml as the
  // workspace root, so one inside an in-repo plugin would hijack a
  // `pnpm install` run from that directory. The repo root approves esbuild.
  // In-workspace neither is scaffolded; the repository's own ignore rules
  // apply there.
  if (!inWorkspace) {
    files.push({
      relPath: "pnpm-workspace.yaml",
      contents: generatePnpmWorkspace(),
    });
    files.push({
      relPath: ".gitignore",
      contents: generateGitignore(),
    });
  }

  // Narrowed on slotTag rather than hasSlot: a boolean does not narrow the
  // SlotTag | undefined that generateRendererTs requires.
  if (slotTag !== undefined) {
    const pascal = pascalIdentifier(name);
    files.push({
      relPath: path.join("src", "renderer.tsx"),
      contents: generateRendererTs(name, slotTag, hasPage),
    });
    files.push({
      relPath: path.join("src", `${pascal}SlotContribution.tsx`),
      contents: generateSlotComponent(name, slotTag),
    });

    if (hasPage) {
      files.push({
        relPath: path.join("src", "pages", `${pascal}Page.tsx`),
        contents: generatePageComponent(name),
      });
    }
  }

  return files;
}
