// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import {
  MAX_WORD_DIFF_CHARS,
  buildRowsFromParsedDiff,
} from "../lastLoadedRepositoryFileTreeSelectedFileSelector";

import type { Change } from "@renderer/utils/highlight/gitDiffParse";

const del = (lineNumber: number, content: string): Change => ({
  type: "delete",
  content,
  lineNumber,
  isDelete: true,
});
const normal = (oldLine: number, newLine: number, content: string): Change => ({
  type: "normal",
  content,
  isNormal: true,
  oldLineNumber: oldLine,
  newLineNumber: newLine,
});

const textOf = (hast: unknown): string =>
  JSON.stringify(hast)
    .match(/"value":"([^"]*)"/g)
    ?.join("") ?? "";

type Row = ReturnType<typeof buildRowsFromParsedDiff>["rows"][number];
const deletedRows = (rows: Row[]) =>
  rows.filter(
    (row): row is Extract<Row, { kind: "deleted" }> => row.kind === "deleted"
  );

describe("buildRowsFromParsedDiff deleted blocks", () => {
  // The timeout is the assertion: the old forward scan per delete was
  // quadratic, and a whole-file delete is nothing but deletes.
  it("handles a 50,000-line deleted file", () => {
    const parsedDiff = Array.from({ length: 50_000 }, (_, i) =>
      del(i + 1, `line ${i + 1}`)
    );

    const { rows } = buildRowsFromParsedDiff({
      path: "big.txt",
      content: "",
      parsedDiff,
    });

    const deleted = deletedRows(rows);
    expect(deleted).toHaveLength(50_000);
    expect(deleted[0].lineNumber).toBe(1);
    expect(deleted[49_999].lineNumber).toBe(50_000);
  }, 10_000);

  it("anchors deletes before the next kept line and keeps their text", () => {
    const { rows } = buildRowsFromParsedDiff({
      path: "file.ts",
      content: "const kept = 1;",
      parsedDiff: [
        del(1, "const a = 1;"),
        del(2, "const b = 2;"),
        normal(3, 1, "const kept = 1;"),
      ],
    });

    expect(rows.map((row) => row.kind)).toEqual(["deleted", "deleted", "line"]);
    const [first, second] = deletedRows(rows);
    expect(textOf(first.hast)).toContain("a");
    expect(textOf(second.hast)).toContain("b");
  });

  it("keeps each deleted row's own text after a line with a lone carriage return", () => {
    const { rows } = buildRowsFromParsedDiff({
      path: "file.txt",
      content: "",
      parsedDiff: [del(1, "one\rstill one"), del(2, "two"), del(3, "three")],
    });

    expect(deletedRows(rows).map((row) => textOf(row.hast))).toEqual([
      '"value":"one"',
      '"value":"two"',
      '"value":"three"',
    ]);
  });

  it("handles 150,000-line deleted blocks before a kept line and at the end of the file", () => {
    const block = (firstLine: number) =>
      Array.from({ length: 150_000 }, (_, i) => del(firstLine + i, "x"));

    const { rows } = buildRowsFromParsedDiff({
      path: "big.txt",
      content: "kept",
      parsedDiff: [...block(1), normal(150_001, 1, "kept"), ...block(150_002)],
    });

    expect(rows).toHaveLength(300_001);
    expect(rows[150_000].kind).toBe("line");
  });

  it("skips the word diff on a modified line pair over the limit", () => {
    const longOld = "x".repeat(MAX_WORD_DIFF_CHARS);
    const { rows } = buildRowsFromParsedDiff({
      path: "file.txt",
      content: "y\n",
      parsedDiff: [
        {
          type: "modified",
          oldContent: longOld,
          newContent: "y",
          isNormal: true,
          oldLineNumber: 1,
          newLineNumber: 1,
        } as Change,
      ],
    });

    const [deleted] = deletedRows(rows);
    expect(JSON.stringify(deleted.hast)).not.toContain("diff-rem");
  });
});
