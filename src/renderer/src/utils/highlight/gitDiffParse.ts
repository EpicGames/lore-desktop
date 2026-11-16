// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import gitdiffParser from "gitdiff-parser";

import type { DeleteChange, InsertChange, NormalChange } from "gitdiff-parser";

export interface ModifiedChange extends Omit<NormalChange, "type" | "content"> {
  type: "modified";
  oldContent: string;
  newContent: string;
}

export type Change =
  | NormalChange
  | InsertChange
  | DeleteChange
  | ModifiedChange;

export const isInsert = (c: Change): c is InsertChange => c.type === "insert";
export const isNormal = (c: Change): c is NormalChange => c.type === "normal";
export const isModified = (c: Change): c is ModifiedChange =>
  c.type === "modified";

export const gitDiffParse = (diffText: string) => {
  const fileDiff = gitdiffParser.parse(diffText)?.[0];
  const hunks = fileDiff?.hunks ?? [];

  const output: Change[] = [];

  for (const hunk of hunks) {
    let deleteIx = -1;

    for (const curr of hunk.changes) {
      output.push(curr as Change);

      if (curr.type === "delete" && deleteIx === -1) {
        deleteIx = output.length - 1;
        continue;
      }

      if (curr.type === "normal" && deleteIx !== -1) {
        deleteIx = -1;
        continue;
      }

      if (curr.type === "insert" && deleteIx !== -1) {
        const del = output[deleteIx] as DeleteChange;
        output.splice(output.length - 1, 1);
        output[deleteIx] = {
          type: "modified",
          oldContent: del.content,
          oldLineNumber: del.lineNumber,
          newContent: curr.content,
          newLineNumber: curr.lineNumber,
        } as ModifiedChange;

        deleteIx = output[deleteIx + 1]?.type === "delete" ? deleteIx + 1 : -1;
      }
    }

    deleteIx = -1;
  }

  return { output };
};
