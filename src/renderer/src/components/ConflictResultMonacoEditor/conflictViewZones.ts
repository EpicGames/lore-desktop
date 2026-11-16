// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { buildViewZoneConfigs } from "./conflictDecorations";
import { VIEWZONE_HEIGHT } from "./monacoEditorConfig";

import type { ResultBlockRange } from "@renderer/utils/buildMergedResult";
import type { BlockResolutions } from "@shared/conflicts";
import type * as monaco from "monaco-editor";

export function applyViewZones(
  editor: monaco.editor.IStandaloneCodeEditor,
  trackedRanges: { blockIndex: number; rangeId: string }[],
  oldViewZoneIds: string[],
  resolutions: BlockResolutions | null,
  manualEdits: Record<number, true>,
  translate: (key: string) => string,
  onResetToBase?: (blockIndex: number) => void
): string[] {
  const currentRanges = trackedRanges.map((tr) => {
    const model = editor.getModel()!;
    const range = model.getDecorationRange(tr.rangeId);
    return {
      blockIndex: tr.blockIndex,
      startLine: range?.startLineNumber ?? 1,
      endLine: range?.endLineNumber ?? 1,
    };
  });

  const blockRanges: ResultBlockRange[] = currentRanges.map((r) => ({
    blockIndex: r.blockIndex,
    startLine: r.startLine,
    endLine: r.endLine,
  }));

  const configs = buildViewZoneConfigs(blockRanges, resolutions, manualEdits);

  const newViewZoneIds: string[] = [];

  editor.changeViewZones((accessor) => {
    for (const id of oldViewZoneIds) {
      accessor.removeZone(id);
    }

    for (const config of configs) {
      const domNode = document.createElement("div");
      domNode.className = "conflict-viewzone-header";

      const label = document.createElement("span");
      label.textContent = config.labelKey ? translate(config.labelKey) : "";
      domNode.appendChild(label);

      const hasChanges =
        !!resolutions?.[config.blockIndex] || !!manualEdits[config.blockIndex];
      if (onResetToBase && hasChanges) {
        const resetBtn = document.createElement("button");
        resetBtn.className = "conflict-viewzone-reset-btn";
        resetBtn.textContent = translate("conflicts.resolution.resetToBase");
        resetBtn.addEventListener("click", () =>
          onResetToBase(config.blockIndex)
        );
        domNode.appendChild(resetBtn);
      }

      domNode.style.height = `${VIEWZONE_HEIGHT}px`;

      const id = accessor.addZone({
        afterLineNumber: config.afterLineNumber,
        heightInPx: VIEWZONE_HEIGHT,
        domNode,
      });
      newViewZoneIds.push(id);
    }
  });

  return newViewZoneIds;
}
