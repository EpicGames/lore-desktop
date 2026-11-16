// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import * as Diff from "diff";

const MAXIMUM_UNCHANGED_CHARS_TO_MERGE = 4;

const isUnchanged = (change: Diff.Change) => !change.added && !change.removed;

export type CharsDiff = {
  old: Diff.ChangeObject<string>[];
  new: Diff.ChangeObject<string>[];
};

export const computeCharsDiff = (
  oldContent: string,
  newContent: string,
  spaces = true
): CharsDiff => {
  if (oldContent && newContent && oldContent !== newContent) {
    let initialOldSpaces = oldContent.match(/^\s+/)?.[0].length ?? 0;
    let initialNewSpaces = newContent.match(/^\s+/)?.[0].length ?? 0;
    let trailingOldSpaces = oldContent.match(/\s+$/)?.[0].length ?? 0;
    let trailingNewSpaces = newContent.match(/\s+$/)?.[0].length ?? 0;

    initialOldSpaces = spaces
      ? Math.min(initialOldSpaces, initialNewSpaces)
      : initialOldSpaces;
    initialNewSpaces = spaces
      ? Math.min(initialOldSpaces, initialNewSpaces)
      : initialNewSpaces;
    trailingOldSpaces = spaces
      ? Math.min(trailingOldSpaces, trailingNewSpaces)
      : trailingOldSpaces;
    trailingNewSpaces = spaces
      ? Math.min(trailingOldSpaces, trailingNewSpaces)
      : trailingNewSpaces;

    const diffFn = spaces ? Diff.diffWordsWithSpace : Diff.diffWords;

    const changes = diffFn(
      oldContent.substring(
        initialOldSpaces,
        oldContent.length - trailingOldSpaces
      ),
      newContent.substring(
        initialNewSpaces,
        newContent.length - trailingNewSpaces
      )
    );

    const charsDiffOld = changes.filter(
      (d) => d.removed || (!d.added && !d.removed)
    );
    // Add the removed initial and trailing spaces back as unchanged chunks
    if (initialOldSpaces) {
      charsDiffOld.unshift({
        added: false,
        removed: false,
        value: " ".repeat(initialOldSpaces),
        count: initialOldSpaces,
      });
    }
    if (trailingOldSpaces) {
      charsDiffOld.push({
        added: false,
        removed: false,
        value: " ".repeat(trailingOldSpaces),
        count: trailingOldSpaces,
      });
    }

    const charsDiffNew = changes.filter(
      (d) => d.added || (!d.added && !d.removed)
    );
    // Add the removed initial and trailing spaces back as unchanged chunks
    if (initialNewSpaces) {
      charsDiffNew.unshift({
        added: false,
        removed: false,
        value: " ".repeat(initialNewSpaces),
        count: initialNewSpaces,
      });
    }
    if (trailingNewSpaces) {
      charsDiffNew.push({
        added: false,
        removed: false,
        value: " ".repeat(trailingNewSpaces),
        count: trailingNewSpaces,
      });
    }

    // Merge small unchanged changes that are between removed areas into the removed area
    for (let changeIx = 0; changeIx < charsDiffOld.length; changeIx++) {
      const change = charsDiffOld[changeIx];

      if (change.removed || isUnchanged(change)) {
        // Expanding unchanged chunks for new diffs
        if (
          charsDiffOld[changeIx - 1]?.removed &&
          isUnchanged(change) &&
          change.value.length <= MAXIMUM_UNCHANGED_CHARS_TO_MERGE
        ) {
          // Walk until we find an removed chunk or a big enough unchanged chunk
          for (let ix = changeIx; ix < charsDiffOld.length; ix++) {
            const nextChange = charsDiffOld[ix];

            if (
              isUnchanged(nextChange) &&
              nextChange.value.length > MAXIMUM_UNCHANGED_CHARS_TO_MERGE
            ) {
              break;
            }

            if (nextChange.removed) {
              charsDiffOld[changeIx] = { ...change, removed: true };
              break;
            }
          }
        }
      }
    }

    // Merge small unchanged changes that are between added areas into the added area
    for (let changeIx = 0; changeIx < charsDiffNew.length; changeIx++) {
      const change = charsDiffNew[changeIx];

      if (change.added || isUnchanged(change)) {
        // Expanding unchanged chunks for new diffs
        if (
          charsDiffNew[changeIx - 1]?.added &&
          isUnchanged(change) &&
          change.value.length <= MAXIMUM_UNCHANGED_CHARS_TO_MERGE
        ) {
          // Walk until we find an added chunk or a big enough unchanged chunk
          for (let ix = changeIx; ix < charsDiffNew.length; ix++) {
            const nextChange = charsDiffNew[ix];

            if (
              isUnchanged(nextChange) &&
              nextChange.value.length > MAXIMUM_UNCHANGED_CHARS_TO_MERGE
            ) {
              break;
            }

            if (nextChange.added) {
              charsDiffNew[changeIx] = { ...change, added: true };
              break;
            }
          }
        }
      }
    }

    return { old: charsDiffOld, new: charsDiffNew };
  }

  return { old: [], new: [] };
};
