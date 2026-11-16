// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { IRevisionMetadata } from "../state/actions/revisionHistory";

export function getRevisionAuthorId(
  metadata: Partial<IRevisionMetadata> | undefined
): string {
  return (
    metadata?.["merged-by"] ||
    metadata?.["created-by"] ||
    metadata?.["committed-by"] ||
    ""
  );
}
