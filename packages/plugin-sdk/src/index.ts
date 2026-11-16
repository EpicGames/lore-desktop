// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @lore-vcs/desktop-plugins-sdk — author-facing contract for Lore Desktop plugins.
export type {
  AnyContribution,
  CommandCallOptions,
  CommandHandler,
  CommandShape,
  ContributionKind,
  DeactivationContext,
  Disposable,
  EventHandler,
  EventType,
  HostCommandArgs,
  HostCommandItem,
  HostCommandName,
  HostCommandResult,
  HostCommands,
  HostData,
  HostDataArgs,
  HostEvents,
  HostNavScopeName,
  LogLevel,
  LoreCallbackPayload,
  PageContribution,
  SlotContribution,
  PluginActivationContext,
  PluginCommands,
  PluginCommandsNamespace,
  PluginEvents,
  PluginManifest,
  PluginModule,
  PluginSource,
  PluginTrust,
  StreamCallbacks,
  StreamHandle,
  StreamingHostCommandName,
  StreamShape,
  TargetableHostTabId,
  UnaryHostCommandName,
  PluginLog,
  UntypedKey,
} from "./types";

export {
  CommandAlreadyRegistered,
  CommandNameInvalid,
  CommandNamespaceViolation,
  CommandNotFound,
  ContributionAlreadyRegistered,
  GrantDenied,
  HostNavScopes,
  TargetableHostTabs,
} from "./types";

// Grant-string parser only. parseManifest and validateEngine deliberately
// stay out of the root entry — it is bundled into the renderer, which has no
// `fs` or `semver`. Reach them through the `/manifest` subpath instead.
export {
  AccessParseError,
  isPluginKey,
  parseAccess,
  parsePluginKey,
} from "./manifest/access";
export type { AccessVerb, ParsedAccess, VerbAccess } from "./manifest/access";

export type {
  Branch,
  BranchLocation,
  BranchPoint,
  Revision,
  RevisionHistoryMetadata,
} from "./repository";

export type { PluginBridge } from "./bridge";
export type {
  JsComponent,
  JsComponentCommands,
  JsComponentContext,
  JsComponentData,
  JsComponentEvents,
  JsInstance,
} from "./jsComponent";

export type { BrandedJsComponent } from "./defineJsComponent";
export {
  createJsComponent,
  defineJsComponent,
  isJsComponent,
} from "./defineJsComponent";

export type {
  AllowedModesFor,
  BranchRowSlotProps,
  BrandedLazySlot,
  EmptySlotProps,
  FileRowSlotProps,
  HostSlotMeta,
  HostSlotPropsMap,
  PageNav,
  PageProvideOptions,
  PageTag,
  RevisionRowSlotProps,
  SlotComponentType,
  SlotLazyLoader,
  SlotMeta,
  SlotMode,
  SlotProps,
  SlotProvideOptions,
  SlotSerializable,
  SlotTag,
} from "./slots";

export { isLazySlot, lazySlot } from "./slots";

export type {
  DataHandle,
  DataSubscription,
  MainDataNamespace,
  PluginData,
  RendererDataNamespace,
} from "./data";

export type {
  AnyPluginDomain,
  CommandInvocationContext,
  DataEntryObject,
  DataImplsFor,
  Domain,
  DomainSource,
  EventBindingsFor,
  EventPayloadDecl,
  HostCommandImplsFor,
  InferCommands,
  InferData,
  InferEvents,
  InferHostCommands,
  PluginDomainInput,
  PluginKey,
} from "./domain";
export { defineDomain, payload } from "./domain";

export type {
  AppCommands,
  AppData,
  AppEvents,
  HostCommandsContract,
  HostDataArgsContract,
  HostDataContract,
  HostEventsContract,
  OrgCommands,
  RepositoryCommands,
  RepositoryData,
  RepositoryDataArgs,
  RepositoryEvents,
  WorkspaceCommands,
  WorkspaceData,
  WorkspaceEvents,
} from "./contract";

export type { CallbackRunStarter } from "./commandRunAdapter";
export { promisifyCommandRun } from "./commandRunAdapter";

export type { PluginPort, PortMessage } from "./port";

export type {
  AllDataKeys,
  AllDataValue,
  CommandArgs,
  CommandKeys,
  CommandResult,
  EventKeys,
  EventPayload,
  MainDataKeys,
  MainDataValue,
  PluginContract,
  RendererDataKeys,
  RendererDataValue,
} from "./pluginContract";

export type {
  MainActivationContext,
  MainRegistrar,
  PluginMainEntry,
} from "./definePlugin";
export { definePluginMain, isPluginMainEntry } from "./definePlugin";

export type {
  PluginRendererEntry,
  RendererActivationContext,
  RendererRegistrar,
} from "./renderer/definePluginRenderer";
export {
  definePluginRenderer,
  isPluginRendererEntry,
} from "./renderer/definePluginRenderer";
