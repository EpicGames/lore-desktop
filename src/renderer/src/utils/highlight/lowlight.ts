// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import bash from "highlight.js/lib/languages/bash";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import dos from "highlight.js/lib/languages/dos";
import ini from "highlight.js/lib/languages/ini";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import text from "highlight.js/lib/languages/plaintext";
import protobuf from "highlight.js/lib/languages/protobuf";
import python from "highlight.js/lib/languages/python";
import rust from "highlight.js/lib/languages/rust";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import { createLowlight } from "lowlight";

import { verse } from "./verseDefinition";

export const lowlight = createLowlight({
  javascript,
  typescript,
  cpp,
  csharp,
  css,
  json,
  markdown,
  dos,
  protobuf,
  python,
  yaml,
  xml,
  bash,
  verse,
  rust,
  ini,
  text,
});

const registeredLanguages = new Set(lowlight.listLanguages());

export const isRegistered = (lang?: string): lang is string =>
  !!lang && registeredLanguages.has(lang);
