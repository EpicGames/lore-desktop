// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// LORE leaves raw `metadata.title` empty — the title is the first line of
// `metadata.message`, with fallbacks for merge/revert/cherry-pick revisions.
// Shared by the revisions selector and the bridge so dialogs match.

import i18nInstance from "@renderer/utils/i18n";

const ZERO_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

export interface DerivedRevisionTitle {
  title: string;
  // Message with the title line stripped off.
  content: string;
  mergeFrom?: string;
  mergeTo?: string;
  revertedFrom?: string;
  cherryPickedFrom?: string;
}

export interface RevisionTitleSource {
  readonly parent: readonly [string, string];
  readonly metadata: {
    readonly message: string | null;
    readonly "reverted-from"?: string;
    readonly "cherry-picked-from"?: string;
  };
}

export function deriveRevisionTitle(
  revision: RevisionTitleSource
): DerivedRevisionTitle {
  const message = revision.metadata.message ?? "";
  let title = message.match(/^[^\r\n]*/)?.[0] ?? "";
  const content = message.slice(title.length).replace(/^[\r\n]+/, "");

  let mergeFrom: string | undefined;
  let mergeTo: string | undefined;
  let revertedFrom: string | undefined;
  let cherryPickedFrom: string | undefined;

  if (!title && revision.parent[1] !== ZERO_HASH) {
    mergeFrom = revision.parent[1].slice(0, 7);
    mergeTo = revision.parent[0].slice(0, 7);
    title = i18nInstance.t("revisions.mergeTitle", {
      from: mergeFrom,
      to: mergeTo,
    });
  }

  if (!title && revision.metadata["reverted-from"]) {
    revertedFrom = revision.metadata["reverted-from"].slice(0, 7);
    title = i18nInstance.t("revisions.revertTitle", {
      revision: revertedFrom,
    });
  }

  if (!title && revision.metadata["cherry-picked-from"]) {
    cherryPickedFrom = revision.metadata["cherry-picked-from"].slice(0, 7);
    title = i18nInstance.t("revisions.cherryPickTitle", {
      revision: cherryPickedFrom,
    });
  }

  return { title, content, mergeFrom, mergeTo, revertedFrom, cherryPickedFrom };
}
