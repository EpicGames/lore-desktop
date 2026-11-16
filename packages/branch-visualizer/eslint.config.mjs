// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import eslintConfigPrettier from "@electron-toolkit/eslint-config-prettier";
import tsEslint from "@electron-toolkit/eslint-config-ts";
import * as eslintPluginEmotion from "@emotion/eslint-plugin";
import eslintPluginImport from "eslint-plugin-import";
import eslintPluginReact from "eslint-plugin-react";
import eslintPluginReactHooks from "eslint-plugin-react-hooks";

// Kept separate from the root config, which ignores this package: CI lints it from a
// `turbo prune` output where the root config and its dependencies are out of reach.
export default tsEslint.config(
  {
    ignores: ["**/node_modules", "**/dist", "**/coverage"],
  },
  tsEslint.configs.recommended,
  eslintPluginReact.configs.flat.recommended,
  eslintPluginReact.configs.flat["jsx-runtime"],
  {
    settings: {
      react: {
        version: "detect",
      },
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parser: tsEslint.parser,
    },
    plugins: {
      "react-hooks": eslintPluginReactHooks,
      "@emotion": eslintPluginEmotion,
      import: eslintPluginImport,
    },
    rules: {
      ...eslintPluginReactHooks.configs.recommended.rules,
      "react/no-unknown-property": ["error", { ignore: ["css"] }],
      "react/display-name": "off",

      "@emotion/jsx-import": "off",
      // Class-based styling of SVG elements goes through @emotion/css on purpose.
      "@emotion/no-vanilla": "off",
      "@emotion/import-from-emotion": "error",
      "@emotion/styled-import": "error",
      "@emotion/syntax-preference": ["warn"],

      "@typescript-eslint/explicit-function-return-type": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", disallowTypeAnnotations: true },
      ],

      "import/order": [
        "error",
        {
          alphabetize: { order: "asc", caseInsensitive: true },
          groups: [
            "builtin",
            "external",
            "internal",
            ["parent", "sibling", "index"],
            "object",
            "type",
          ],
          pathGroupsExcludedImportTypes: ["builtin"],
          "newlines-between": "always",
          warnOnUnassignedImports: true,
        },
      ],
      "import/first": "error",
      "import/newline-after-import": ["error", { count: 1 }],
      "import/no-duplicates": "error",
    },
  },
  eslintConfigPrettier
);
