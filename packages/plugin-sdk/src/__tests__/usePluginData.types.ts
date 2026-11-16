// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Compile-only type assertions for createPluginDataHook. This file is NOT
// a Vitest test and is never executed: `build:check` (tsc --noEmit over
// src/**, run by `build`) compiling it without errors IS the assertion.
// tsdown excludes `src/**/__tests__/**`, so nothing here reaches dist/.

/* eslint-disable react-hooks/rules-of-hooks */

import { createPluginDataHook } from "../react/usePluginData";

import type { PluginContract } from "../pluginContract";

// --- Test contract -------------------------------------------------------

interface TestContract extends PluginContract {
  main: {
    data: {
      counter: number;
      label: string;
    };
  };
  renderer: {
    data: {
      theme: string;
      fontSize: number;
    };
  };
}

const usePluginData = createPluginDataHook<TestContract>();

// =========================================================================
// Positive controls — must compile cleanly
// =========================================================================

// (#1) Renderer-owned key returns [value, setter].
const [_theme, _setTheme] = usePluginData("theme");
void _theme;
void _setTheme;

// (#2) Value type is correctly inferred for renderer-owned key, including
// the undefined the hook returns while dormant or not yet exposed.
const _themeStr: string | undefined = _theme;
void _themeStr;

// (#3) Setter accepts the correct type.
_setTheme("light");

// (#4) Main-owned key returns [value] (single-element tuple).
const [_counter] = usePluginData("counter");
void _counter;

// (#5) Value type is correctly inferred for main-owned key, including the
// undefined read before the host replicates the value from main.
const _counterNum: number | undefined = _counter;
void _counterNum;

// (#6) Plain string (foreign/untyped) returns [unknown].
const [_foreign] = usePluginData("plugin:other/status");
void _foreign;

// (#7) Renderer-owned key with number type.
const [_fontSize, _setFontSize] = usePluginData("fontSize");
void _fontSize;
_setFontSize(16);

// =========================================================================
// Dormant window — the value type must admit undefined
// =========================================================================

// (#8) A consumer's exact dormant check compiles. tsc permits `=== undefined`
// against any type, so this does not by itself prove undefined is in the
// type — #9 is what pins that. Kept because this spelling is the one
// consumers reach for, and it must stay legal.
const _themeIsDormant: boolean = _theme === undefined;
void _themeIsDormant;

const _counterIsDormant: boolean = _counter === undefined;
void _counterIsDormant;

// (#9) undefined is assignable to the value type. This is the assertion with
// teeth: #2 and #5 would still pass if the value were narrowed back to `T`,
// whereas this fails, pinning the type to exactly `T | undefined`.
const _themeUndefined: typeof _theme = undefined;
void _themeUndefined;

const _counterUndefined: typeof _counter = undefined;
void _counterUndefined;

// (#10) Guarding recovers the non-optional value, so the widening costs the
// consumer no precision — `items.length` after a guard still typechecks.
if (_theme !== undefined) {
  const _narrowedTheme: string = _theme;
  void _narrowedTheme;
}

// =========================================================================
// Negative assertions — each @ts-expect-error must suppress a real error
// =========================================================================

// (#11) No setter on a main-owned key.
// @ts-expect-error — main-owned keys are read-only; destructuring a setter from a single-element tuple is a compile error
const [, _mainSetter] = usePluginData("counter");
void _mainSetter;

// (#12) No setter on a foreign key.
// @ts-expect-error — foreign keys are read-only; destructuring a setter from a single-element tuple is a compile error
const [, _foreignSetter] = usePluginData("plugin:other/status");
void _foreignSetter;

// (#13) Setter rejects wrong type.
// @ts-expect-error — theme is string, not number
_setTheme(42);
