// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { BlockResolutionChoice } from "@shared/conflicts";

import { applyBlockResolutionEdits } from "./applyBlockResolutionEdits";

import type { ConflictBlock } from "@shared/conflicts";
import type * as monaco from "monaco-editor";

class FakeRange {
  constructor(
    public startLineNumber: number,
    public startColumn: number,
    public endLineNumber: number,
    public endColumn: number
  ) {}
}

function rangesOverlap(
  a: { startLineNumber: number; endLineNumber: number },
  b: { startLineNumber: number; endLineNumber: number }
) {
  return (
    a.startLineNumber <= b.endLineNumber && b.startLineNumber <= a.endLineNumber
  );
}

// Mirrors Monaco's real constraint: a single executeEdits call rejects an
// edits array containing two overlapping ranges ("Overlapping ranges are
// not allowed!"). One call per edit — this fix — can never trigger it.
function createFakeEditor(decorationRanges: Record<string, FakeRange>) {
  // Ordered log of undo-stack boundaries and edits, so tests can assert the
  // whole bulk resolution forms exactly one undo step.
  const log: string[] = [];

  const executeEdits = vi.fn(
    (_id: string, edits: monaco.editor.IIdentifiedSingleEditOperation[]) => {
      for (let i = 0; i < edits.length; i++) {
        for (let j = i + 1; j < edits.length; j++) {
          if (
            rangesOverlap(
              edits[i].range as FakeRange,
              edits[j].range as FakeRange
            )
          ) {
            throw new Error("Overlapping ranges are not allowed!");
          }
        }
      }
      log.push("edit");
    }
  );

  const pushStackElement = vi.fn(() => {
    log.push("boundary");
  });

  const model = {
    getDecorationRange: (id: string) => decorationRanges[id],
    getLineMaxColumn: () => 80,
    pushStackElement,
  };

  const editor = {
    getModel: () => model,
    executeEdits,
  } as unknown as monaco.editor.IStandaloneCodeEditor;

  const monacoInstance = {
    Range: FakeRange,
  } as unknown as typeof monaco;

  return { editor, monacoInstance, executeEdits, pushStackElement, log };
}

describe("applyBlockResolutionEdits", () => {
  // Two adjacent blocks with no separating context: block 0's accepted side
  // has zero lines, so its result range collapses onto block 1's line —
  // both tracked ranges land on line 2.
  const blocks: ConflictBlock[] = [
    {
      blockIndex: 0,
      oursLines: [],
      theirsLines: ["theirs A"],
      baseLines: ["baseA"],
      contextBefore: ["header"],
      contextAfter: [],
    },
    {
      blockIndex: 1,
      oursLines: ["ours B"],
      theirsLines: ["theirs B"],
      baseLines: ["baseB"],
      contextBefore: [],
      contextAfter: ["footer"],
    },
  ];

  const trackedRanges = [
    { blockIndex: 0, rangeId: "dec-0" },
    { blockIndex: 1, rangeId: "dec-1" },
  ];

  it("applies both changed blocks without throwing when their ranges collide", () => {
    const { editor, monacoInstance, executeEdits } = createFakeEditor({
      "dec-0": new FakeRange(2, 1, 2, 1),
      "dec-1": new FakeRange(2, 1, 2, 1),
    });

    const didEdit = applyBlockResolutionEdits({
      editor,
      monacoInstance,
      trackedRanges,
      conflictBlocks: blocks,
      prevResolutions: {},
      blockResolutions: {
        0: BlockResolutionChoice.ACCEPT_CURRENT,
        1: BlockResolutionChoice.ACCEPT_CURRENT,
      },
      manuallyEditedBlocks: {},
    });

    expect(didEdit).toBe(true);
    // One executeEdits call per changed block — never a batch of 2+ ranges.
    expect(executeEdits).toHaveBeenCalledTimes(2);
    for (const call of executeEdits.mock.calls) {
      expect(call[1]).toHaveLength(1);
    }
  });

  it("brackets all block edits in a single undo step", () => {
    const { editor, monacoInstance, log } = createFakeEditor({
      "dec-0": new FakeRange(2, 1, 2, 1),
      "dec-1": new FakeRange(2, 1, 2, 1),
    });

    applyBlockResolutionEdits({
      editor,
      monacoInstance,
      trackedRanges,
      conflictBlocks: blocks,
      prevResolutions: {},
      blockResolutions: {
        0: BlockResolutionChoice.ACCEPT_CURRENT,
        1: BlockResolutionChoice.ACCEPT_CURRENT,
      },
      manuallyEditedBlocks: {},
    });

    // No boundary between the two edits: Monaco appends them to the same open
    // undo element, so one Ctrl+Z reverts the whole bulk resolution.
    expect(log).toEqual(["boundary", "edit", "edit", "boundary"]);
  });

  it("returns false and skips executeEdits when no resolution changed", () => {
    const { editor, monacoInstance, executeEdits, pushStackElement } =
      createFakeEditor({
        "dec-0": new FakeRange(2, 1, 2, 1),
        "dec-1": new FakeRange(2, 1, 2, 1),
      });

    const resolutions = { 0: BlockResolutionChoice.ACCEPT_CURRENT };
    const didEdit = applyBlockResolutionEdits({
      editor,
      monacoInstance,
      trackedRanges,
      conflictBlocks: blocks,
      prevResolutions: resolutions,
      blockResolutions: resolutions,
      manuallyEditedBlocks: {},
    });

    expect(didEdit).toBe(false);
    expect(executeEdits).not.toHaveBeenCalled();
    // A no-op must not split the user's in-progress typing into two undo steps.
    expect(pushStackElement).not.toHaveBeenCalled();
  });

  it("skips manually edited blocks even when their resolution changed", () => {
    const { editor, monacoInstance, executeEdits } = createFakeEditor({
      "dec-0": new FakeRange(2, 1, 2, 1),
      "dec-1": new FakeRange(3, 1, 3, 1),
    });

    const didEdit = applyBlockResolutionEdits({
      editor,
      monacoInstance,
      trackedRanges,
      conflictBlocks: blocks,
      prevResolutions: {},
      blockResolutions: {
        0: BlockResolutionChoice.ACCEPT_CURRENT,
        1: BlockResolutionChoice.ACCEPT_CURRENT,
      },
      manuallyEditedBlocks: { 0: true },
    });

    expect(didEdit).toBe(true);
    expect(executeEdits).toHaveBeenCalledTimes(1);
  });

  it("does not pass the CRLF line endings' trailing CR into the edit text", () => {
    const { editor, monacoInstance, executeEdits } = createFakeEditor({
      "dec-0": new FakeRange(1, 1, 2, 1),
    });

    applyBlockResolutionEdits({
      editor,
      monacoInstance,
      trackedRanges: [{ blockIndex: 0, rangeId: "dec-0" }],
      conflictBlocks: [
        {
          blockIndex: 0,
          oursLines: ["ours 1\r", "ours 2\r"],
          theirsLines: ["theirs 1\r"],
          baseLines: ["base 1\r"],
          contextBefore: [],
          contextAfter: ["after\r", ""],
        },
      ],
      prevResolutions: {},
      blockResolutions: { 0: BlockResolutionChoice.ACCEPT_CURRENT },
      manuallyEditedBlocks: {},
    });

    // A trailing "\r" here becomes an extra empty line under the block in Monaco.
    expect(executeEdits.mock.calls[0][1][0].text).toBe("ours 1\nours 2");
  });

  it("would throw if all changed blocks were batched into a single executeEdits call (pre-fix behavior)", () => {
    const { editor, executeEdits } = createFakeEditor({});

    expect(() =>
      editor.executeEdits("conflict-resolution", [
        { range: new FakeRange(2, 1, 2, 1), text: "" },
        { range: new FakeRange(2, 1, 2, 1), text: "ours B" },
      ])
    ).toThrow("Overlapping ranges are not allowed!");
    expect(executeEdits).toHaveBeenCalledTimes(1);
  });
});
