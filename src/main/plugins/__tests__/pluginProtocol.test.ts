// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, realpath, rmSync, symlinkSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import { protocol } from "electron";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  initPluginProtocol,
  registerPluginProtocolScheme,
} from "../pluginProtocol";

import type * as FsModuleNs from "fs";

type FsModule = typeof FsModuleNs;

// realpath.native is wrapped (not replaced), same as
// resolveInsideDirectory.test.ts, so a test can simulate a VFS mount (SWFS,
// FUSE) that rejects the native call while the portable one keeps working.
vi.mock("fs", async (importOriginal) => {
  const actual = await importOriginal<FsModule>();
  const realpathMock = vi.fn(actual.realpath) as typeof actual.realpath & {
    native: typeof actual.realpath.native;
  };
  realpathMock.native = vi.fn(actual.realpath.native);
  return { ...actual, realpath: realpathMock };
});

vi.mock("electron", () => ({
  protocol: {
    registerSchemesAsPrivileged: vi.fn(),
    handle: vi.fn(),
  },
}));

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return {
    default: fns,
    ...fns,
  };
});

const PLUGIN_ID = "@urc/hello";
const ENCODED_ID = encodeURIComponent(PLUGIN_ID);

let tmpRoot: string;
let pluginDir: string;

beforeEach(() => {
  tmpRoot = path.join(
    os.tmpdir(),
    `urc-plugin-protocol-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  pluginDir = path.join(tmpRoot, "plugins", "@urc", "hello");
  mkdirSync(pluginDir, { recursive: true });
  vi.clearAllMocks();
});

afterEach(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

function mockRequest(url: string): Request {
  return { url } as unknown as Request;
}

function captureHandler(): (req: Request) => Promise<Response> {
  const calls = vi.mocked(protocol.handle).mock.calls;
  const last = calls[calls.length - 1];
  return last[1] as (req: Request) => Promise<Response>;
}

describe("registerPluginProtocolScheme", () => {
  it("registers urc-plugin as a privileged scheme with ES-module-compatible flags", () => {
    registerPluginProtocolScheme();

    expect(protocol.registerSchemesAsPrivileged).toHaveBeenCalledWith([
      {
        scheme: "urc-plugin",
        privileges: {
          standard: true,
          secure: true,
          supportFetchAPI: true,
          // corsEnabled so renderer-hosted plugin pages and surfaces can
          // fetch assets cross-origin. Identity/containment is enforced by
          // the handler itself, not by same-origin policy.
          corsEnabled: true,
          bypassCSP: false,
        },
      },
    ]);
  });
});

describe("initPluginProtocol", () => {
  it("registers a protocol handler for urc-plugin", () => {
    initPluginProtocol(() => pluginDir);
    expect(protocol.handle).toHaveBeenCalledWith(
      "urc-plugin",
      expect.any(Function)
    );
  });

  it("returns 200 with text/javascript for a .js file inside the plugin", async () => {
    const widgetSrc = "export default function W() { return null; }";
    mkdirSync(path.join(pluginDir, "dist", "widgets"), { recursive: true });
    writeFileSync(
      path.join(pluginDir, "dist", "widgets", "chip.js"),
      widgetSrc
    );

    initPluginProtocol((id) => (id === PLUGIN_ID ? pluginDir : null));
    const handler = captureHandler();

    const response = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/widgets/chip.js`)
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/javascript");
    expect(await response.text()).toBe(widgetSrc);
  });

  it("maps .mjs to text/javascript, .map to application/json, .wasm to application/wasm, everything else to octet-stream", async () => {
    mkdirSync(path.join(pluginDir, "dist"), { recursive: true });
    writeFileSync(path.join(pluginDir, "dist", "m.mjs"), "export {}");
    writeFileSync(path.join(pluginDir, "dist", "m.map"), "{}");
    writeFileSync(path.join(pluginDir, "dist", "blob.wasm"), "\0asm");
    writeFileSync(path.join(pluginDir, "dist", "blob.bin"), "\0bin");

    initPluginProtocol(() => pluginDir);
    const handler = captureHandler();

    const mjs = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/m.mjs`)
    );
    const map = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/m.map`)
    );
    // WebAssembly.instantiateStreaming() rejects anything but application/wasm.
    const wasm = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/blob.wasm`)
    );
    const unknown = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/blob.bin`)
    );

    expect(mjs.headers.get("Content-Type")).toBe("text/javascript");
    expect(map.headers.get("Content-Type")).toBe("application/json");
    expect(wasm.headers.get("Content-Type")).toBe("application/wasm");
    expect(unknown.headers.get("Content-Type")).toBe(
      "application/octet-stream"
    );
  });

  it("maps .html, .css, .svg, .png, .woff2 to the correct Content-Type", async () => {
    // Browsers enforce strict MIME checking: stylesheets whose response
    // Content-Type is not text/css are rejected, and HTML documents must
    // be served as text/html for correct UTF-8 decoding.
    mkdirSync(path.join(pluginDir, "dist", "vendor"), { recursive: true });
    writeFileSync(
      path.join(pluginDir, "dist", "vendor", "index.html"),
      "<!doctype html><html></html>"
    );
    writeFileSync(
      path.join(pluginDir, "dist", "vendor", "style.css"),
      "body { color: red; }"
    );
    writeFileSync(
      path.join(pluginDir, "dist", "vendor", "icon.svg"),
      "<svg></svg>"
    );
    writeFileSync(path.join(pluginDir, "dist", "vendor", "asset.png"), "png");
    writeFileSync(path.join(pluginDir, "dist", "vendor", "font.woff2"), "wf2");

    initPluginProtocol(() => pluginDir);
    const handler = captureHandler();

    const html = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/vendor/index.html`)
    );
    const css = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/vendor/style.css`)
    );
    const svg = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/vendor/icon.svg`)
    );
    const png = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/vendor/asset.png`)
    );
    const woff2 = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/vendor/font.woff2`)
    );

    expect(html.headers.get("Content-Type")).toBe("text/html");
    expect(css.headers.get("Content-Type")).toBe("text/css");
    expect(svg.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(png.headers.get("Content-Type")).toBe("image/png");
    expect(woff2.headers.get("Content-Type")).toBe("font/woff2");
  });

  it("returns 404 when the plugin id is unknown", async () => {
    initPluginProtocol(() => null);
    const handler = captureHandler();

    const response = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/chip.js`)
    );

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Plugin not found");
  });

  it("does not leak files above the plugin root via `..` segments", async () => {
    // Seed a file OUTSIDE the plugin dir — we must never serve this.
    writeFileSync(path.join(tmpRoot, "escape.js"), "leaked");

    initPluginProtocol(() => pluginDir);
    const handler = captureHandler();

    // WHATWG URL normalization collapses `..` segments before our handler
    // sees the path, so this decodes to "/escape.js" relative to the plugin
    // dir — which is absent inside the plugin, yielding 404. The critical
    // invariant is that it is NOT 200 with the leaked file's contents.
    const response = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/../../escape.js`)
    );

    expect(response.status).not.toBe(200);
    expect(await response.text()).not.toBe("leaked");
  });

  it("returns 403 when a symlink inside the plugin targets a file outside it", async () => {
    // Seed a file OUTSIDE the plugin dir and a symlink INSIDE the plugin
    // that points at it. URL normalization can't help here — this is the
    // case `resolveInsideDirectory` + realpath layering is designed for.
    const outside = path.join(tmpRoot, "secret.js");
    writeFileSync(outside, "do-not-leak");
    const insideSymlink = path.join(pluginDir, "leak.js");
    symlinkSync(outside, insideSymlink);

    initPluginProtocol(() => pluginDir);
    const handler = captureHandler();

    const response = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/leak.js`)
    );

    expect(response.status).toBe(403);
    expect(await response.text()).toBe("Forbidden");
  });

  it("returns 404 when the requested file does not exist inside the plugin", async () => {
    initPluginProtocol(() => pluginDir);
    const handler = captureHandler();

    const response = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/missing.js`)
    );

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Not Found");
  });
});

describe("initPluginProtocol — VFS mount (native realpath rejects)", () => {
  afterEach(() => {
    vi.mocked(realpath.native).mockReset();
  });

  it("falls back to the portable realpath and still serves the file", async () => {
    writeFileSync(path.join(pluginDir, "widget.js"), "export {}");
    vi.mocked(realpath.native).mockImplementation(
      (_target, callback: (err: NodeJS.ErrnoException | null) => void) => {
        callback(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
      }
    );

    initPluginProtocol(() => pluginDir);
    const handler = captureHandler();
    const response = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/widget.js`)
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("export {}");
  });

  it("still returns 403 for a symlink escape once the fallback resolves it", async () => {
    const outside = path.join(tmpRoot, "secret.js");
    writeFileSync(outside, "do-not-leak");
    symlinkSync(outside, path.join(pluginDir, "leak.js"));
    vi.mocked(realpath.native).mockImplementation(
      (_target, callback: (err: NodeJS.ErrnoException | null) => void) => {
        callback(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
      }
    );

    initPluginProtocol(() => pluginDir);
    const handler = captureHandler();
    const response = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/leak.js`)
    );

    expect(response.status).toBe(403);
  });
});

describe("initPluginProtocol — generation segment", () => {
  const ENTRY_SRC = "export const entry = 1;";
  const CHUNK_SRC = "export const page = 1;";

  beforeEach(() => {
    mkdirSync(path.join(pluginDir, "dist", "chunks"), { recursive: true });
    writeFileSync(path.join(pluginDir, "dist", "renderer.js"), ENTRY_SRC);
    writeFileSync(path.join(pluginDir, "dist", "chunks", "p-1.js"), CHUNK_SRC);
    initPluginProtocol((id) => (id === PLUGIN_ID ? pluginDir : null));
  });

  it("serves the same file with and without a leading g<N> segment", async () => {
    const handler = captureHandler();

    const bare = await handler(
      mockRequest(`urc-plugin://plugins/${ENCODED_ID}/dist/renderer.js`)
    );
    const generated = await handler(
      mockRequest(`urc-plugin://plugins/g7/${ENCODED_ID}/dist/renderer.js`)
    );

    expect(bare.status).toBe(200);
    expect(generated.status).toBe(200);
    expect(await generated.text()).toBe(ENTRY_SRC);
  });

  it("serves a chunk resolved relative to a generation-prefixed entry", async () => {
    const handler = captureHandler();
    const entry = `urc-plugin://plugins/g3/${ENCODED_ID}/dist/renderer.js`;

    const response = await handler(
      mockRequest(new URL("./chunks/p-1.js", entry).href)
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(CHUNK_SRC);
  });

  it("does not leak files above the plugin root through a prefixed URL", async () => {
    writeFileSync(path.join(tmpRoot, "escape.js"), "leaked");
    const handler = captureHandler();

    for (const url of [
      `urc-plugin://plugins/g1/${ENCODED_ID}/../../escape.js`,
      `urc-plugin://plugins/g1/${ENCODED_ID}/..%2F..%2F..%2Fescape.js`,
    ]) {
      const response = await handler(mockRequest(url));
      expect(response.status).not.toBe(200);
      expect(await response.text()).not.toBe("leaked");
    }
  });

  it("rejects a generation segment with nothing after it", async () => {
    const handler = captureHandler();

    const response = await handler(mockRequest(`urc-plugin://plugins/g7/`));

    expect(response.status).toBe(400);
  });

  it.each([
    ["an encoded segment", `%67%37/${ENCODED_ID}/dist/renderer.js`],
    ["a second segment", `g7/g8/${ENCODED_ID}/dist/renderer.js`],
    ["a leading zero", `g07/${ENCODED_ID}/dist/renderer.js`],
  ])(
    "strips only one canonical segment, so %s is read as an id",
    async (_l, rest) => {
      const handler = captureHandler();

      const response = await handler(
        mockRequest(`urc-plugin://plugins/${rest}`)
      );

      expect(response.status).toBe(404);
      expect(await response.text()).toBe("Plugin not found");
    }
  );
});

// Verification via real WHATWG URL parsing rather than string inspection.
// The handler relies on Chromium's `new URL()` normalization for its
// security boundary (path collapse, hostname normalization), so tests
// must exercise the same parser — not a hand-rolled string split —
// otherwise they mask parser-level regressions like the one that
// motivated the path-based shape.
describe("URL shape — WHATWG URL round-trip", () => {
  it("parses a scoped pluginId out of the first path segment", () => {
    const parsed = new URL(
      `urc-plugin://plugins/${encodeURIComponent("@urc/hello")}/dist/widgets/chip.js`
    );
    expect(parsed.hostname).toBe("plugins");
    const segments = parsed.pathname.split("/").filter(Boolean);
    expect(decodeURIComponent(segments[0])).toBe("@urc/hello");
    expect(segments.slice(1).join("/")).toBe("dist/widgets/chip.js");
  });

  it("parses an unscoped pluginId out of the first path segment", () => {
    const parsed = new URL(`urc-plugin://plugins/simple-plugin/main.js`);
    expect(parsed.hostname).toBe("plugins");
    const segments = parsed.pathname.split("/").filter(Boolean);
    expect(segments[0]).toBe("simple-plugin");
    expect(segments.slice(1).join("/")).toBe("main.js");
  });

  it("rejects the legacy hostname-based shape with HTTP 400", async () => {
    // Legacy shape — pluginId used as hostname. Chromium's WHATWG URL
    // parser silently strips or mangles '%2F' inside hostnames (scoped
    // ids like '@urc/hello' encode to '%40urc%2Fhello'), so we never
    // serve this shape. This test fails if the hostname==="plugins"
    // check is removed from pluginProtocol.ts — regression sentinel.
    initPluginProtocol(() => pluginDir);
    const handler = captureHandler();

    const response = await handler(
      mockRequest(`urc-plugin://${ENCODED_ID}/dist/widgets/chip.js`)
    );

    expect(response.status).toBe(400);
    expect(await response.text()).toBe("Bad Request");
  });

  it("rejects an unscoped pluginId used as the hostname (unscoped ids parse cleanly but the shape is still wrong)", async () => {
    // For an unscoped id like 'simple-plugin', Chromium's URL parser
    // accepts it as a hostname (no encoded slash to choke on). The
    // handler still rejects it — single-shape policy.
    initPluginProtocol(() => pluginDir);
    const handler = captureHandler();

    const response = await handler(
      mockRequest(`urc-plugin://simple-plugin/main.js`)
    );

    expect(response.status).toBe(400);
  });
});
