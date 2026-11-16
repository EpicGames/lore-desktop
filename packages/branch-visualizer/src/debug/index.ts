// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

export {
  DEBUG_DUMP_ENABLED,
  startConsoleCapture,
  stopConsoleCapture,
  getCapturedLogs,
  clearCapturedLogs,
} from "./captureConsole";

export {
  recordEvent,
  recordAction,
  trackPendingRequest,
  completePendingRequest,
  getEventHistory,
  clearEventHistory,
  createDebugMiddleware,
} from "./eventHistory";

export {
  createDebugDump,
  serializeDebugDump,
  copyDebugDumpToClipboard,
  downloadDebugDump,
  type IDebugDump,
  type IDebugDumpParams,
  type IDebugDumpMeta,
  type IDebugDumpViewport,
  type IDebugDumpComputed,
} from "./createDebugDump";

export { runDiagnostics } from "./diagnostics";

export {
  parseDumpJson,
  loadDumpFromFile,
  loadDumpFromClipboard,
  applyDumpToStore,
  extractMockDataFromDump,
  generateTestFromDump,
  getDumpSummary,
  type IReplayResult,
} from "./replayDump";

export { DebugDumpButton, type IDebugDumpButtonProps } from "./DebugDumpButton";
export {
  InternalDebugDumpButton,
  type IInternalDebugDumpButtonProps,
} from "./InternalDebugDumpButton";

export {
  setDebugState,
  getDebugState,
  clearDebugState,
  type IDebugComputedState,
} from "./debugState";
