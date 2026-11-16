// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Shared by the header and each row so columns stay aligned.
// The last track must be a fixed width — never auto/min-content/max-content.
// Each row is an independent grid, so a content-sized track resolves to each
// row's own content width, desynchronising column alignment across the list.
export const BRANCH_GRID_COLUMNS = "minmax(0, 1fr) minmax(0, 1fr) 120px 200px";
