// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createAction } from "@reduxjs/toolkit";

export interface IRevisionMetadata {
  timestamp: number;
  message: string;
  branch: string;
  "merged-by": string;
  "created-by": string;
  "committed-by": string;
  "reviewed-by": string;
  "change-request": string;
  "status-checks": string;
  /** Revision ID from which this revision was restored (new field) */
  "restored-from"?: string;
  /** Revision ID from which this revision was promoted (legacy field) */
  "promoted-from"?: string;
}

export const revisionHistoryRequested = createAction<
  {
    branchId?: string;
    onlyLocal?: boolean;
    onlyRemote?: boolean;
    revisionId?: string;
    date?: number;
    length?: number;
    onlyBranch?: boolean;
  },
  string
>("revisions/revisionHistoryRequested");

export type RevisionHistoryRequestedType = ReturnType<
  typeof revisionHistoryRequested
>;

export const getMissingParentRevisions = createAction<
  {
    [id: string]: string;
  },
  string
>("revisions/getMissingParentRevisions");

export type MissingParentRevisionsType = ReturnType<
  typeof getMissingParentRevisions
>;

export const revisionHistoryForRevision = createAction<
  {
    revisionId: string;
    parentRevisionId: string;
  },
  string
>("revisions/revisionHistoryForRevision");

export type RevisionHistoryForRevisionType = ReturnType<
  typeof revisionHistoryForRevision
>;

export const parentRevisionProbeRequested = createAction<string>(
  "revisions/parentRevisionProbeRequested"
);
