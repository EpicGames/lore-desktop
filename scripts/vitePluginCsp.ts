// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createHash } from "node:crypto";

import type { Plugin } from "vite";

const CSP_META_RE =
  /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)(")/;
const SCRIPT_SRC_RE = /(^|;)\s*script-src(?=\s|;|$)[^;]*/;

// The browser hashes the inline element's exact text, so `content` must be the
// string emitted between the tags, byte for byte.
export function scriptHashSource(content: string): string {
  const digest = createHash("sha256").update(content, "utf8").digest("base64");
  return `'sha256-${digest}'`;
}

// Throws instead of returning the html unchanged: a page without the policy or
// its script-src would ship with the inline script blocked, or with no CSP.
export function addScriptSrcSources(
  html: string,
  sources: readonly string[]
): string {
  const meta = CSP_META_RE.exec(html);
  if (meta === null) {
    throw new Error("[csp] no Content-Security-Policy <meta> in the page");
  }
  const policy = meta[2];
  const directive = SCRIPT_SRC_RE.exec(policy);
  if (directive === null) {
    throw new Error("[csp] the Content-Security-Policy has no script-src");
  }
  const end = directive.index + directive[0].length;
  const updatedPolicy =
    policy.slice(0, end) + " " + sources.join(" ") + policy.slice(end);
  return (
    html.slice(0, meta.index) +
    meta[1] +
    updatedPolicy +
    meta[3] +
    html.slice(meta.index + meta[0].length)
  );
}

export const DEV_CSP_NONCE = "lore-dev";

// The dev server injects inline scripts the build never emits (the React Fast
// Refresh preamble from @vitejs/plugin-react). Vite stamps a nonce on every
// script it serves, so only those run: 'unsafe-inline' would also let through
// inline scripts and handlers the packaged policy blocks. A fixed nonce is
// fine because it exists only on the dev server.
export function devInlineScriptCsp(): Plugin {
  return {
    name: "urc-dev-inline-script-csp",
    apply: "serve",
    config: () => ({ html: { cspNonce: DEV_CSP_NONCE } }),
    transformIndexHtml(html) {
      return addScriptSrcSources(html, [`'nonce-${DEV_CSP_NONCE}'`]);
    },
  };
}
