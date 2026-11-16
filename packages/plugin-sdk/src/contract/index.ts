// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Composition point: one extends clause per domain. Add future domains here.

import type { AppData, AppEvents, AppCommands } from "./app";
import type { OrgCommands } from "./org";
import type {
  RepositoryData,
  RepositoryDataArgs,
  RepositoryEvents,
  RepositoryCommands,
} from "./repository";
import type {
  WorkspaceCommands,
  WorkspaceData,
  WorkspaceEvents,
} from "./workspace";

export interface HostDataContract
  extends RepositoryData, AppData, WorkspaceData {}
export interface HostDataArgsContract extends RepositoryDataArgs {}
export interface HostEventsContract
  extends RepositoryEvents, AppEvents, WorkspaceEvents {}
export interface HostCommandsContract
  extends RepositoryCommands, AppCommands, OrgCommands, WorkspaceCommands {}

export type {
  RepositoryData,
  RepositoryDataArgs,
  RepositoryEvents,
  RepositoryCommands,
} from "./repository";
export type { AppData, AppEvents, AppCommands } from "./app";
export type { OrgCommands } from "./org";
export type {
  WorkspaceCommands,
  WorkspaceData,
  WorkspaceEvents,
} from "./workspace";
