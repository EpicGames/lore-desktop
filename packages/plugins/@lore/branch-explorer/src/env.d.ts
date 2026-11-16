// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Optional, not vite/client's always-present env: the bundles keep
// `import.meta.env` verbatim, so only the dev server's /@fs transform fills it
// in; a packaged plugin loads over urc-plugin:// and sees undefined.
interface ImportMeta {
  readonly env?: { readonly DEV?: boolean };
}
