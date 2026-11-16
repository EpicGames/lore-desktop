// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { mkdirSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { parseManifest } from "../manifestParser";

let tmpRoot: string;

beforeEach(() => {
  tmpRoot = path.join(
    os.tmpdir(),
    `urc-plugin-parser-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  mkdirSync(tmpRoot, { recursive: true });
});

afterEach(() => {
  rmSync(tmpRoot, { recursive: true, force: true });
});

function writePkg(contents: unknown) {
  writeFileSync(
    path.join(tmpRoot, "package.json"),
    typeof contents === "string" ? contents : JSON.stringify(contents, null, 2)
  );
}

describe("parseManifest", () => {
  it("parses a valid manifest", () => {
    writePkg({
      name: "@urc/hello",
      version: "0.1.0",
      description: "reference plugin",
      engines: { lore: "^0.1.0" },
      plugin: {
        main: "dist/main.js",
        access: ["call:app.versions", "events:fs.changed"],
      },
    });

    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.manifest.id).toBe("@urc/hello");
      expect(result.manifest.version).toBe("0.1.0");
      expect(result.manifest.enginesLore).toBe("^0.1.0");
      expect(result.manifest.main).toBe("dist/main.js");
      expect(result.manifest.access).toEqual([
        "call:app.versions",
        "events:fs.changed",
      ]);
    }
  });

  it("reports missing package.json", () => {
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("missing-package-json");
  });

  it("reports invalid JSON", () => {
    writePkg("{ not: json }");
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("invalid-json");
  });

  it("rejects unscoped name", () => {
    writePkg({
      name: "not-scoped",
      version: "0.1.0",
      engines: { lore: "^0.1.0" },
      plugin: { main: "dist/main.js" },
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("invalid-name");
  });

  it("rejects missing version", () => {
    writePkg({
      name: "@urc/no-version",
      engines: { lore: "^0.1.0" },
      plugin: { main: "dist/main.js" },
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("missing-version");
  });

  it("rejects missing engines.lore", () => {
    writePkg({
      name: "@urc/no-engines",
      version: "0.1.0",
      plugin: { main: "dist/main.js" },
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("missing-engines-lore");
  });

  // engines.urc was the previous spelling. It carries no meaning now, so a
  // manifest still using it must fail rather than silently load unvalidated.
  it("rejects a manifest carrying only the legacy engines.urc", () => {
    writePkg({
      name: "@urc/legacy-engines",
      version: "0.1.0",
      engines: { urc: "^0.1.0" },
      plugin: { main: "dist/main.js" },
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("missing-engines-lore");
  });

  it("rejects missing plugin.main", () => {
    writePkg({
      name: "@urc/no-main",
      version: "0.1.0",
      engines: { lore: "^0.1.0" },
      plugin: {},
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("missing-main");
  });

  it("rejects an absolute plugin.main (path traversal defense)", () => {
    writePkg({
      name: "@urc/evil-abs",
      version: "0.1.0",
      engines: { lore: "^0.1.0" },
      plugin: { main: "/etc/passwd" },
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("unsafe-main");
  });

  it("rejects a plugin.main with `..` traversal", () => {
    writePkg({
      name: "@urc/evil-traverse",
      version: "0.1.0",
      engines: { lore: "^0.1.0" },
      plugin: { main: "../../../evil.js" },
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("unsafe-main");
  });

  it("parses a manifest with a valid plugin.renderer", () => {
    writePkg({
      name: "@urc/with-renderer",
      version: "0.1.0",
      engines: { lore: "^0.1.0" },
      plugin: {
        main: "dist/main.js",
        renderer: "dist/renderer.js",
      },
    });

    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.manifest.renderer).toBe("dist/renderer.js");
    }
  });

  it("omits plugin.renderer when absent", () => {
    writePkg({
      name: "@urc/no-renderer",
      version: "0.1.0",
      engines: { lore: "^0.1.0" },
      plugin: { main: "dist/main.js" },
    });

    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect("renderer" in result.manifest).toBe(false);
    }
  });

  it("rejects an absolute plugin.renderer (path traversal defense)", () => {
    writePkg({
      name: "@urc/evil-renderer-abs",
      version: "0.1.0",
      engines: { lore: "^0.1.0" },
      plugin: { main: "dist/main.js", renderer: "/etc/passwd" },
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("unsafe-renderer");
  });

  it("rejects a plugin.renderer with `..` traversal", () => {
    writePkg({
      name: "@urc/evil-renderer-traverse",
      version: "0.1.0",
      engines: { lore: "^0.1.0" },
      plugin: { main: "dist/main.js", renderer: "../escape.js" },
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe("unsafe-renderer");
  });

  it("rejects an empty-string plugin.renderer", () => {
    writePkg({
      name: "@urc/empty-renderer",
      version: "0.1.0",
      engines: { lore: "^0.1.0" },
      plugin: { main: "dist/main.js", renderer: "" },
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-renderer");
    }
  });

  it("rejects a non-string plugin.renderer", () => {
    writePkg({
      name: "@urc/non-string-renderer",
      version: "0.1.0",
      engines: { lore: "^0.1.0" },
      plugin: { main: "dist/main.js", renderer: 123 },
    });
    const result = parseManifest(tmpRoot, "bundled");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-renderer");
    }
  });
});

// Base manifest used by unknown-field and access tests. Individual tests
// shallow-merge their plugin-section overrides on top.
const BASE_PLUGIN_ID = "@urc/demo";
const BASE_PKG = {
  name: BASE_PLUGIN_ID,
  version: "0.1.0",
  engines: { lore: "^0.1.0" },
  plugin: {
    main: "dist/main.js",
    access: [],
  },
};

// Helper: write a package.json that merges plugin-level overrides on top of
// the base manifest and run parseManifest against the tmp dir.
function runParse(pluginOverrides: Record<string, unknown>) {
  writeFileSync(
    path.join(tmpRoot, "package.json"),
    JSON.stringify(
      {
        ...BASE_PKG,
        plugin: {
          ...BASE_PKG.plugin,
          ...pluginOverrides,
        },
      },
      null,
      2
    )
  );
  return parseManifest(tmpRoot, "bundled");
}

describe("parseManifest unknown-field rejection", () => {
  it("rejects contributes with unknown-field and points at provide()", () => {
    const result = runParse({ contributes: { pages: [] } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("unknown-field");
    if (result.error.kind !== "unknown-field") return;
    expect(result.error.field).toBe("plugin.contributes");
    expect(result.error.hint).toContain("provide()");
  });

  it("rejects activationEvents with unknown-field and points at activateEagerly()", () => {
    const result = runParse({ activationEvents: ["app:launched"] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("unknown-field");
    if (result.error.kind !== "unknown-field") return;
    expect(result.error.field).toBe("plugin.activationEvents");
    expect(result.error.hint).toContain("activateEagerly()");
  });

  it("rejects an empty activationEvents array", () => {
    const result = runParse({ activationEvents: [] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("unknown-field");
  });

  it("rejects an arbitrary unknown field", () => {
    const result = runParse({ bogus: true });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("unknown-field");
    if (result.error.kind !== "unknown-field") return;
    expect(result.error.field).toBe("plugin.bogus");
    expect(result.error.hint).toBe("this field is not recognized");
  });

  it("accepts a manifest with no unknown fields", () => {
    const result = runParse({});
    expect(result.ok).toBe(true);
  });
});

describe("parseManifest trust tier", () => {
  it("derives trust=verified for bundled source", () => {
    const result = runParse({});
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.trust).toBe("verified");
  });

  it("derives trust=verified for dev source via parseManifest second arg", () => {
    writeFileSync(
      path.join(tmpRoot, "package.json"),
      JSON.stringify({
        ...BASE_PKG,
        plugin: { ...BASE_PKG.plugin, access: [] },
      })
    );
    const result = parseManifest(tmpRoot, "dev");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.trust).toBe("verified");
  });

  it("derives trust=unsigned for user source", () => {
    writeFileSync(
      path.join(tmpRoot, "package.json"),
      JSON.stringify({
        ...BASE_PKG,
        plugin: { ...BASE_PKG.plugin, access: [] },
      })
    );
    const result = parseManifest(tmpRoot, "user");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.trust).toBe("unsigned");
  });
});

describe("parseManifest access grants", () => {
  it("valid access array parses onto manifest", () => {
    const result = runParse({
      access: [
        "call:app.versions",
        "events:fs.changed",
        "data:repository.path",
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.access).toEqual([
      "call:app.versions",
      "events:fs.changed",
      "data:repository.path",
    ]);
  });

  it("absent access defaults to empty array", () => {
    const result = runParse({});
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.manifest.access).toEqual([]);
  });

  it("rejects non-array access with invalid-access", () => {
    const result = runParse({ access: "call:app.versions" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("invalid-access");
    if (result.error.kind !== "invalid-access") return;
    expect(result.error.entry).toBe("(non-array)");
  });

  it("rejects non-string entry in access array with invalid-access", () => {
    const result = runParse({ access: ["call:app.versions", 42] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("invalid-access");
    if (result.error.kind !== "invalid-access") return;
    expect(result.error.entry).toBe("42");
  });

  it("rejects malformed grant (missing verb prefix) with invalid-access", () => {
    const result = runParse({ access: ["app.versions"] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("invalid-access");
    if (result.error.kind !== "invalid-access") return;
    expect(result.error.entry).toBe("app.versions");
  });

  it("rejects unknown verb with invalid-access", () => {
    const result = runParse({ access: ["bogus:x"] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("invalid-access");
    if (result.error.kind !== "invalid-access") return;
    expect(result.error.entry).toBe("bogus:x");
  });

  it("rejects call grant with host wildcard with invalid-access", () => {
    const result = runParse({ access: ["call:repository.*"] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe("invalid-access");
  });
});
