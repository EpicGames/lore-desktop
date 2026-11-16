// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import tsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker";

self.MonacoEnvironment = {
  getWorker(_: unknown, label: string) {
    if (label === "typescript" || label === "javascript") {
      return new tsWorker();
    }
    return new editorWorker();
  },
};

loader.config({ monaco });

// Disable diagnostics — we only need syntax coloring, not error squiggles.
// The defaults live at monaco.languages.typescript.typescriptDefaults (not directly on monaco.languages).
const tsLang = (monaco.languages as Record<string, unknown>).typescript as
  | Record<string, unknown>
  | undefined;

if (tsLang) {
  const diagnosticsOff = {
    noSemanticValidation: true,
    noSyntaxValidation: true,
    noSuggestionDiagnostics: true,
  };
  type Defaults = {
    setDiagnosticsOptions: (opts: typeof diagnosticsOff) => void;
    setCompilerOptions: (opts: Record<string, unknown>) => void;
  };

  (tsLang.typescriptDefaults as Defaults | undefined)?.setDiagnosticsOptions(
    diagnosticsOff
  );
  (tsLang.javascriptDefaults as Defaults | undefined)?.setDiagnosticsOptions(
    diagnosticsOff
  );

  // Prevent loading standard lib definitions — not needed and avoids noise
  (tsLang.typescriptDefaults as Defaults | undefined)?.setCompilerOptions({
    noLib: true,
    allowNonTsExtensions: true,
  });
  (tsLang.javascriptDefaults as Defaults | undefined)?.setCompilerOptions({
    noLib: true,
    allowNonTsExtensions: true,
  });
}
