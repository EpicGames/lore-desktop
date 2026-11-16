// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export {
  AccessParseError,
  isPluginKey,
  parseAccess,
  parsePluginKey,
} from "./access";
export type { AccessVerb, ParsedAccess, VerbAccess } from "./access";
export {
  describeManifestError,
  parseManifest,
  PLUGIN_NAME_PATTERN,
} from "./parseManifest";
export type { ManifestError, ManifestResult } from "./parseManifest";
export { describeValidationFailure, validateEngine } from "./validateEngine";
export type { ValidationResult } from "./validateEngine";
