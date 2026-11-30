// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Renderer tests alias electron-log/renderer here: outside Electron the real
// logger keeps the test worker from exiting, so the run hangs.
const noop = (..._args: unknown[]) => {};

const log = {
  error: noop,
  warn: noop,
  info: noop,
  verbose: noop,
  debug: noop,
  silly: noop,
  log: noop,
};

export default log;
