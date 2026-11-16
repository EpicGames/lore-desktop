// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import json from "highlight.js/lib/languages/json";
import { createLowlight } from "lowlight";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";

export const lowlightJson = createLowlight({
  json,
});

export const highlightJsonObject = (jsObject: object, expanded = false) =>
  toJsxRuntime(
    lowlightJson.highlight(
      "json",
      expanded ? JSON.stringify(jsObject, null, 2) : JSON.stringify(jsObject)
    ),
    {
      Fragment,
      jsx,
      jsxs,
    }
  );
