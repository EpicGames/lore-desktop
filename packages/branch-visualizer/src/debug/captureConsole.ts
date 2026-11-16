// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Enable debug dump in development mode OR when Redux DevTools are enabled
export const DEBUG_DUMP_ENABLED =
  import.meta.env?.DEV || import.meta.env?.VITE_REDUX_DEV_TOOLS === "true";

interface IConsoleEntry {
  timestamp: string;
  level: "error" | "warn";
  message: string;
  stack?: string;
}

const MAX_ENTRIES = 100;
const capturedLogs: IConsoleEntry[] = [];

let isCapturing = false;
let originalConsoleError: typeof console.error;
let originalConsoleWarn: typeof console.warn;

const formatArgs = (args: unknown[]): string => {
  return args
    .map((arg) => {
      if (arg instanceof Error) {
        return `${arg.message}\n${arg.stack || ""}`;
      }
      if (typeof arg === "object") {
        try {
          return JSON.stringify(arg);
        } catch {
          return String(arg);
        }
      }
      return String(arg);
    })
    .join(" ");
};

const addEntry = (level: "error" | "warn", args: unknown[]): void => {
  const entry: IConsoleEntry = {
    timestamp: new Date().toISOString(),
    level,
    message: formatArgs(args),
  };

  if (level === "error") {
    const stack = new Error().stack;
    if (stack) {
      entry.stack = stack.split("\n").slice(3).join("\n");
    }
  }

  capturedLogs.push(entry);

  if (capturedLogs.length > MAX_ENTRIES) {
    capturedLogs.shift();
  }
};

export const startConsoleCapture = (): void => {
  if (!DEBUG_DUMP_ENABLED) return;
  if (isCapturing) return;

  originalConsoleError = console.error;
  originalConsoleWarn = console.warn;

  console.error = (...args: unknown[]) => {
    addEntry("error", args);
    originalConsoleError.apply(console, args);
  };

  console.warn = (...args: unknown[]) => {
    addEntry("warn", args);
    originalConsoleWarn.apply(console, args);
  };

  isCapturing = true;
};

export const stopConsoleCapture = (): void => {
  if (!DEBUG_DUMP_ENABLED) return;
  if (!isCapturing) return;

  console.error = originalConsoleError;
  console.warn = originalConsoleWarn;

  isCapturing = false;
};

export const getCapturedLogs = (): {
  errors: IConsoleEntry[];
  warnings: IConsoleEntry[];
} => {
  if (!DEBUG_DUMP_ENABLED) {
    return { errors: [], warnings: [] };
  }
  return {
    errors: capturedLogs.filter((entry) => entry.level === "error"),
    warnings: capturedLogs.filter((entry) => entry.level === "warn"),
  };
};

export const clearCapturedLogs = (): void => {
  if (!DEBUG_DUMP_ENABLED) return;
  capturedLogs.length = 0;
};
