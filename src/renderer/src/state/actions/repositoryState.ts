// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAction } from "@reduxjs/toolkit";

// The last list entry with this repository id was removed. Two clones share
// one id, so removing one of them alone does not send it.
export const repositoryStateRemoved = createAction<{ repositoryId: string }>(
  "repositories/stateRemoved"
);

// Revision histories for branch ids outside keepBranchIds are no longer
// reachable: the branch is neither listed nor archived.
export const revisionBucketsPruned = createAction<{
  repositoryId: string;
  keepBranchIds: string[];
}>("revisions/bucketsPruned");
