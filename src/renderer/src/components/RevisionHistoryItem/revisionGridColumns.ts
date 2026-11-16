// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { belowContainer, breakpointValues } from "@renderer/theme/breakpoints";

// Shared by the header and each row so columns stay aligned.
export const REVISIONS_CONTAINER_NAME = "revisions";

// Floor (not bare 1fr) so the message stays readable on narrow panels.
export const REVISION_TITLE_COLUMN = "minmax(18ch, 1fr)";

// User Date Number ID CTA. Fixed widths only — never fr/auto/min-content.
// fr would let the title starve them; auto/min-content would desynchronise
// column alignment because each row is an independent grid whose auto track
// resolves to its own content width (rows with different action counts get
// different CTA widths, shifting every preceding column).
export const REVISION_COLUMNS_WIDE = "24ch 16ch 8ch 8ch 8ch";
export const REVISION_COLUMNS_NARROW = "12ch 10ch 6ch 8ch 8ch";

export const revisionsNarrowQuery = belowContainer(
  REVISIONS_CONTAINER_NAME,
  breakpointValues.md
);
