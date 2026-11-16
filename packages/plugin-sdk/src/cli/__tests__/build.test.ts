// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { build as esbuild } from "esbuild";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { describeManifestError, parseManifest } from "../../manifest";
import { CliCommandError } from "../args";
import { runBuild } from "../commands/build";
import { runPack } from "../commands/pack";
import { edsIconBarrelPlugin } from "../esbuildPlugins";
import {
  brokenTypedFiles,
  captureConsoleError,
  fixtureFiles,
  LOCAL_HELPER_MARKER,
  PACKAGE_ROOT,
  PAGE_BODY_MARKER,
  pluginFixture,
  rejection,
  removeTempDirs,
  silenceLog,
  SUMMARY_HTML,
  tempDir,
  TYPECHECK_TIMEOUT_MS,
  typedFixture,
  typedFixtureFiles,
  VENDOR_HTML,
} from "./pluginFixture";

import type { BuildCommandOptions, PackCommandOptions } from "../args";

// A name the built SDK re-exports but the fixture never imports, so finding it
// in the plugin's own bundle means the SDK was inlined.
const SDK_ONLY_EXPORT = "promisifyCommandRun";

beforeEach(() => {
  silenceLog();
});

afterEach(() => {
  vi.restoreAllMocks();
  removeTempDirs();
});

// Bundling alone is what every case outside "runBuild type check" proves, and
// this fixture could not pass a check it never installed a compiler for.
function buildOptions(dir: string): BuildCommandOptions {
  return { command: "build", dir, help: false, typecheck: false };
}

const DIST_PATHS = [
  "main.js",
  "main.js.map",
  "renderer.js",
  "renderer.js.map",
  "pages/home.js",
  "pages/home.js.map",
  "pages/types.js",
  "pages/home.test.js",
  "widgets/clock.js",
  "embedded/summary.html",
  "vendor/index.html",
  "keep.txt",
] as const;

const STALE_DIST_FILE = "left over from a previous build\n";

const STALE_MAIN = "stale main\n";

// Bundles left by sources that have since been renamed away, so nothing in
// this build can rewrite them.
const STALE_PAGE = "stale page bundle\n";

// Unowned files sitting inside directories the build does write into.
const STALE_VENDOR_HTML = `<!doctype html><title>stale vendor</title>\n`;

const STALE_EMBEDDED_HTML = `<!doctype html><title>stale embedded</title>\n`;

// Lives outside the plugin, so finding it rewritten means the merge followed a
// link out of dist/.
const PRECIOUS_TARGET = "precious\n";

const DEEP_RESOURCE_HTML = `<!doctype html><title>fixture deep</title>\n`;

// Fails esbuild as the renderer entry, which is the last tier, so the main
// tier has already been written when the build gives up.
const BROKEN_RENDERER_TSX = "export default (;\n";

type DistPath = (typeof DIST_PATHS)[number];

// The temporary directory build stages its tiers in before copying them into
// dist/; one still here means a path skipped the cleanup.
function stagingDirs(pluginDir: string): string[] {
  return readdirSync(pluginDir).filter((name) => name.startsWith(".dist-"));
}

// Snapshots the entire dist/ tree recursively, recording symlinks by their target so a replaced link is detected too.
function distSnapshot(pluginDir: string): Record<string, Buffer> {
  const snapshot: Record<string, Buffer> = Object.create(null);
  const distDir = path.join(pluginDir, "dist");

  function walk(relDir: string): void {
    const absDir = path.join(distDir, relDir);
    if (!existsSync(absDir)) return;

    const entries = readdirSync(absDir, { withFileTypes: true });
    for (const entry of entries) {
      const rel = relDir ? path.join(relDir, entry.name) : entry.name;
      const abs = path.join(distDir, rel);

      if (entry.isSymbolicLink()) {
        snapshot[rel] = Buffer.from(`symlink:${readlinkSync(abs)}`);
      } else if (entry.isDirectory()) {
        walk(rel);
      } else {
        snapshot[rel] = readFileSync(abs);
      }
    }
  }

  walk("");
  return snapshot;
}

// Absent files are null rather than missing keys so a renamed output surfaces
// as a failed content assertion instead of an undefined lookup.
function snapshotDist(pluginDir: string): Record<DistPath, string | null> {
  const distDir = path.join(pluginDir, "dist");
  const snapshot: Partial<Record<DistPath, string | null>> = {};

  for (const relPath of DIST_PATHS) {
    const absPath = path.join(distDir, ...relPath.split("/"));
    snapshot[relPath] = existsSync(absPath)
      ? readFileSync(absPath, "utf8")
      : null;
  }

  return snapshot as Record<DistPath, string | null>;
}

describe("runBuild on an out-of-tree plugin", () => {
  let dist: Record<DistPath, string | null>;

  // Built once and snapshotted, so the per-test temp-dir cleanup cannot
  // invalidate the cases that follow the first one.
  beforeAll(async () => {
    silenceLog();
    const pluginDir = pluginFixture({
      ...fixtureFiles(),
      [path.join("dist", "keep.txt")]: STALE_DIST_FILE,
    });
    await runBuild(buildOptions(pluginDir));
    dist = snapshotDist(pluginDir);
  });

  // Unlike the renderer tiers, the main bundle keeps its sourceMappingURL:
  // Node honours it under --enable-source-maps and nothing logs its absence.
  it("bundles the main tier to dist/main.js as CommonJS with a linked sourcemap", () => {
    expect(dist["main.js"]).not.toBeNull();
    expect(dist["main.js.map"]).not.toBeNull();
    expect(dist["main.js"]).toContain("//# sourceMappingURL=main.js.map");
    expect(dist["main.js"]).toContain("module.exports");
    expect(dist["main.js"]).not.toMatch(/^export /m);
  });

  it("leaves the SDK and electron as require()s of the host", () => {
    expect(dist["main.js"]).toContain(
      'require("@lore-vcs/desktop-plugins-sdk")'
    );
    expect(dist["main.js"]).toContain('require("electron")');
  });

  // The host's loader redirects only the exact root specifier, and an
  // installed zip has no node_modules, so a subpath left external would fail
  // at require() time.
  it("bundles SDK subpaths instead of leaving them external", () => {
    expect(dist["main.js"]).not.toContain(
      'require("@lore-vcs/desktop-plugins-sdk/manifest")'
    );
    expect(dist["main.js"]).toContain("PLUGIN_NAME_PATTERN");
  });

  // Only the outputs the build owns are replaced, so an author's hand-placed
  // file in dist/ survives a rebuild.
  it("keeps files in dist/ it does not own", () => {
    expect(dist["keep.txt"]).toBe(STALE_DIST_FILE);
  });

  it("bundles the plugin's own modules into the main tier", () => {
    expect(dist["main.js"]).toContain(LOCAL_HELPER_MARKER);
  });

  it("does not inline the SDK's own runtime", () => {
    // Without this guard a renamed SDK export would make the absence check
    // below pass for the wrong reason.
    const sdkCjs = readFileSync(
      path.join(PACKAGE_ROOT, "dist", "index.cjs"),
      "utf8"
    );
    expect(sdkCjs).toContain(`exports.${SDK_ONLY_EXPORT}`);

    expect(dist["main.js"]).not.toContain(SDK_ONLY_EXPORT);
  });

  it("bundles the renderer entry to dist/renderer.js with a sourcemap", () => {
    expect(dist["renderer.js"]).not.toBeNull();
    expect(dist["renderer.js.map"]).not.toBeNull();
  });

  // pack strips the maps, so a sourceMappingURL left in the bundle would have
  // the host's dev server log a failed load for every installed plugin.
  it("writes renderer-tier maps without a sourceMappingURL comment", () => {
    for (const bundle of ["renderer.js", "pages/home.js"]) {
      expect(dist[bundle as DistPath]).not.toContain("sourceMappingURL");
    }
  });

  it("leaves react and the SDK's react subpath as ESM imports", () => {
    expect(dist["renderer.js"]).toContain('from "react"');
    expect(dist["renderer.js"]).toMatch(
      /from ?"@lore-vcs\/desktop-plugins-sdk\/react"/
    );
  });

  it("prefixes the renderer bundle with the require shim", () => {
    expect(dist["renderer.js"]).toContain("const require = (id) =>");
  });

  it("rewrites an EDS icon subpath to the externalized barrel", () => {
    expect(dist["renderer.js"]).toMatch(/from ?"@epicgames\/eds-react"/);
    expect(dist["renderer.js"]).not.toContain("@epicgames/eds-react/icons/");
  });

  it("bundles flat page entries", () => {
    expect(dist["pages/home.js"]).not.toBeNull();
    expect(dist["pages/home.js.map"]).not.toBeNull();
  });

  it("does not build src/widgets/", () => {
    expect(dist["widgets/clock.js"]).toBeNull();
  });

  it("skips test files and declaration files", () => {
    expect(dist["pages/home.test.js"]).toBeNull();
    expect(dist["pages/types.js"]).toBeNull();
  });

  it("flattens resources/ into dist/ and keeps the vendor/ prefix", () => {
    expect(dist["embedded/summary.html"]).toBe(SUMMARY_HTML);
    expect(dist["vendor/index.html"]).toBe(VENDOR_HTML);
  });
});

describe("runBuild renderer-entry code splitting", () => {
  const CHUNKS_DIR = "chunks";
  const STALE_CHUNK = "stale chunk bundle\n";

  function chunkNames(pluginDir: string): string[] {
    const dir = path.join(pluginDir, "dist", CHUNKS_DIR);
    if (!existsSync(dir)) return [];
    return readdirSync(dir).filter((name) => name.endsWith(".js"));
  }

  function readRenderer(pluginDir: string): string {
    return readFileSync(path.join(pluginDir, "dist", "renderer.js"), "utf8");
  }

  it("emits the lazily imported page as a chunk instead of inlining it", async () => {
    const pluginDir = pluginFixture();

    await runBuild(buildOptions(pluginDir));

    const renderer = readRenderer(pluginDir);
    expect(renderer).not.toContain(PAGE_BODY_MARKER);

    const chunks = chunkNames(pluginDir);
    expect(chunks).not.toHaveLength(0);

    const bodies = chunks.map((name) =>
      readFileSync(path.join(pluginDir, "dist", CHUNKS_DIR, name), "utf8")
    );
    expect(
      bodies.filter((body) => body.includes(PAGE_BODY_MARKER))
    ).toHaveLength(1);
  });

  // The host serves the entry from dist/ and resolves the chunk against it —
  // /@fs/<dir>/dist/chunks/… in dev, urc-plugin://…/dist/chunks/… packaged —
  // so the specifier has to stay relative and name the chunk directory.
  it("imports the chunk from renderer.js by a relative dist/chunks/ path", async () => {
    const pluginDir = pluginFixture();

    await runBuild(buildOptions(pluginDir));

    const match = /import\("\.\/chunks\/([^"]+\.js)"\)/.exec(
      readRenderer(pluginDir)
    );
    expect(match).not.toBeNull();
    expect(chunkNames(pluginDir)).toContain(match![1]);
  });

  // Chunk names carry a content hash, so a stale one collides with nothing and
  // would survive every rebuild — and ship in the archive pack writes.
  it("removes a stale chunk on rebuild", async () => {
    const pluginDir = pluginFixture({
      ...fixtureFiles(),
      [path.join("dist", CHUNKS_DIR, "gone-AAAAAAAA.js")]: STALE_CHUNK,
    });

    await runBuild(buildOptions(pluginDir));

    expect(
      existsSync(path.join(pluginDir, "dist", CHUNKS_DIR, "gone-AAAAAAAA.js"))
    ).toBe(false);
    expect(chunkNames(pluginDir)).not.toHaveLength(0);
  });

  // The metafile check is wired into the build, not merely unit-tested: a
  // static import puts the page in the entry whatever splitting does, and the
  // build has to refuse rather than ship a boot-time page download.
  it("refuses a renderer entry that imports a page statically", async () => {
    const files = fixtureFiles();
    files[path.join("src", "renderer.tsx")] =
      'import FixtureHome from "./pages/home";\n\n' +
      "export default function FixtureRenderer() {\n" +
      "  return <FixtureHome />;\n}\n";
    const pluginDir = pluginFixture(files);

    const error = await rejection(runBuild(buildOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain("renderer.js inlines page module(s)");
    expect(error.message).toMatch(/pages\/home\.tsx/);
    expect(existsSync(path.join(pluginDir, "dist", "renderer.js"))).toBe(false);
  });

  // dist/chunks is an output directory now, so a link planted at it has to be
  // refused before the build writes anything, like dist/pages is.
  it("refuses to build through a symlinked dist/chunks and writes nothing", async () => {
    const pluginDir = pluginFixture({
      ...fixtureFiles(),
      [path.join("dist", "keep.txt")]: STALE_DIST_FILE,
    });
    const target = tempDir("lore-build-target-");
    symlinkSync(target, path.join(pluginDir, "dist", CHUNKS_DIR), "dir");

    const error = await rejection(runBuild(buildOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain("dist/chunks is a symbolic link");
    expect(existsSync(path.join(pluginDir, "dist", "main.js"))).toBe(false);
    expect(readdirSync(target)).toEqual([]);
  });
});

describe("runBuild failures", () => {
  it("reports a manifest error in describeManifestError's words", async () => {
    const files = fixtureFiles();
    files["package.json"] = `${JSON.stringify(
      {
        name: "@acme/fixture",
        version: "1.2.3",
        engines: { lore: ">=0.9.0-0 <1.0.0" },
        plugin: { renderer: "dist/renderer.js", access: [] },
      },
      null,
      2
    )}\n`;
    const pluginDir = pluginFixture(files);

    const parsed = parseManifest(pluginDir, "dev");
    expect(parsed.ok).toBe(false);
    const expected = parsed.ok ? "" : describeManifestError(parsed.error);

    const error = await rejection(runBuild(buildOptions(pluginDir)));
    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toBe(expected);
  });

  it("names src/main.ts when the main entry is absent", async () => {
    const files = fixtureFiles();
    delete files[path.join("src", "main.ts")];

    const error = await rejection(runBuild(buildOptions(pluginFixture(files))));
    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toMatch(/src\/main\.ts/);
  });

  it("rejects a directory that does not exist", async () => {
    const error = await rejection(
      runBuild(buildOptions(path.join(tempDir("lore-build-"), "absent")))
    );
    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toMatch(/Not a directory/);
  });

  it("converts an esbuild failure into a CliCommandError", async () => {
    const files = fixtureFiles();
    files[path.join("src", "main.ts")] = "export const broken = (;\n";

    const error = await rejection(runBuild(buildOptions(pluginFixture(files))));
    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toMatch(/Build failed/);
  });

  // The main tier succeeds, into the staging directory; only the copy into
  // dist/ makes a build visible, so the tier that failed after it cannot have
  // replaced the installed bundle.
  it("leaves dist/ byte-identical when a later tier fails", async () => {
    const files = fixtureFiles();
    files[path.join("src", "renderer.tsx")] = BROKEN_RENDERER_TSX;
    const pluginDir = pluginFixture({
      ...files,
      [path.join("dist", "main.js")]: STALE_MAIN,
      [path.join("dist", "keep.txt")]: STALE_DIST_FILE,
    });

    const error = await rejection(runBuild(buildOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toBe("Build failed.");

    const distDir = path.join(pluginDir, "dist");
    expect(readFileSync(path.join(distDir, "main.js"), "utf8")).toBe(
      STALE_MAIN
    );
    expect(readFileSync(path.join(distDir, "keep.txt"), "utf8")).toBe(
      STALE_DIST_FILE
    );
    expect(existsSync(path.join(distDir, "renderer.js"))).toBe(false);
    expect(stagingDirs(pluginDir)).toEqual([]);
  });

  // statSync follows the link, so without the lstat guard esbuild and cpSync
  // would write beneath whatever a cloned plugin pointed dist/ at.
  it.each([
    { rel: "dist", seed: {} },
    { rel: "dist/vendor", seed: { [path.join("dist", "keep.txt")]: "real\n" } },
    {
      rel: "dist/embedded",
      seed: { [path.join("dist", "keep.txt")]: "real\n" },
    },
  ])(
    "refuses to build through a symlinked $rel and writes nothing",
    async ({ rel, seed }) => {
      const pluginDir = pluginFixture({ ...fixtureFiles(), ...seed });
      const target = tempDir("lore-build-target-");
      const linkPath = path.join(pluginDir, ...rel.split("/"));
      mkdirSync(path.dirname(linkPath), { recursive: true });
      symlinkSync(target, linkPath, "dir");

      const error = await rejection(runBuild(buildOptions(pluginDir)));
      expect(error).toBeInstanceOf(CliCommandError);
      expect(error.message).toContain(`${rel} is a symbolic link`);
      expect(existsSync(path.join(pluginDir, "dist", "main.js"))).toBe(false);
      expect(readdirSync(target)).toEqual([]);
    }
  );
});

describe("runBuild staging", () => {
  // dev's SIGINT handler calls process.exit(), which skips the finally that
  // normally removes the staging directory; an "exit" listener is the only
  // cleanup that still runs on that path.
  it("registers an exit hook for the staging dir only for the build's lifetime", async () => {
    const pluginDir = pluginFixture();
    const baseline = process.listenerCount("exit");
    const onSpy = vi.spyOn(process, "on");

    await runBuild(buildOptions(pluginDir));

    const exitHooks = onSpy.mock.calls.filter(([event]) => event === "exit");
    expect(exitHooks).toHaveLength(1);
    // dev rebuilds in the same process, so a hook left registered per rebuild
    // would pile up and remove a directory the build no longer owns.
    expect(process.listenerCount("exit")).toBe(baseline);

    // The finally has removed the directory already, so the hook has to
    // tolerate an absent path: it runs during exit, where a throw has nowhere
    // to go.
    const hook = exitHooks[0][1] as () => void;
    expect(() => hook()).not.toThrow();
  });

  it("deregisters the staging exit hook when a tier fails", async () => {
    const files = fixtureFiles();
    files[path.join("src", "renderer.tsx")] = BROKEN_RENDERER_TSX;
    const pluginDir = pluginFixture(files);
    const baseline = process.listenerCount("exit");
    const onSpy = vi.spyOn(process, "on");

    const error = await rejection(runBuild(buildOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    const exitHooks = onSpy.mock.calls.filter(([event]) => event === "exit");
    expect(exitHooks).toHaveLength(1);
    expect(process.listenerCount("exit")).toBe(baseline);
    expect(stagingDirs(pluginDir)).toEqual([]);
  });

  it("leaves no staging directory behind after a successful build", async () => {
    const pluginDir = pluginFixture();

    await runBuild(buildOptions(pluginDir));

    expect(stagingDirs(pluginDir)).toEqual([]);
  });

  // The output-directory check cannot see this one: dist/ itself is a real
  // directory and the link is at a file the merge writes.
  it("refuses to merge over a symlinked dist/main.js and leaves its target untouched", async () => {
    const target = path.join(tempDir("lore-build-target-"), "target.js");
    writeFileSync(target, PRECIOUS_TARGET, "utf8");
    const pluginDir = pluginFixture({
      ...fixtureFiles(),
      [path.join("dist", "keep.txt")]: STALE_DIST_FILE,
    });
    const distDir = path.join(pluginDir, "dist");
    symlinkSync(target, path.join(distDir, "main.js"), "file");

    const before = distSnapshot(pluginDir);
    const error = await rejection(runBuild(buildOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain("dist/main.js is a symbolic link");
    expect(distSnapshot(pluginDir)).toEqual(before);
    expect(readFileSync(target, "utf8")).toBe(PRECIOUS_TARGET);
    expect(lstatSync(path.join(distDir, "main.js")).isSymbolicLink()).toBe(
      true
    );
    expect(readFileSync(path.join(distDir, "keep.txt"), "utf8")).toBe(
      STALE_DIST_FILE
    );
    expect(stagingDirs(pluginDir)).toEqual([]);
  });

  // dist/embedded is an output directory and checked up front, but a directory
  // nested inside a resource tree is not, and the merge writes through it.
  it("refuses to merge into a symlinked intermediate dist/ directory", async () => {
    const pluginDir = pluginFixture({
      ...fixtureFiles(),
      [path.join("resources", "embedded", "deep", "page.html")]:
        DEEP_RESOURCE_HTML,
    });
    const distDir = path.join(pluginDir, "dist");
    const target = tempDir("lore-build-target-");
    mkdirSync(path.join(distDir, "embedded"), { recursive: true });
    symlinkSync(target, path.join(distDir, "embedded", "deep"), "dir");

    writeFileSync(path.join(target, "sentinel.txt"), "keep me\n", "utf8");
    const before = distSnapshot(pluginDir);
    const error = await rejection(runBuild(buildOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain("dist/embedded/deep is a symbolic link");
    expect(readdirSync(target)).toEqual(["sentinel.txt"]);
    expect(readFileSync(path.join(target, "sentinel.txt"), "utf8")).toBe(
      "keep me\n"
    );
    expect(distSnapshot(pluginDir)).toEqual(before);
    expect(stagingDirs(pluginDir)).toEqual([]);
  });

  it("still overwrites a regular pre-existing dist/main.js", async () => {
    const pluginDir = pluginFixture({
      ...fixtureFiles(),
      [path.join("dist", "main.js")]: STALE_MAIN,
    });

    await runBuild(buildOptions(pluginDir));

    const main = readFileSync(path.join(pluginDir, "dist", "main.js"), "utf8");
    expect(main).not.toBe(STALE_MAIN);
    expect(main).toContain("module.exports");
  });
});

describe("runBuild owned outputs", () => {
  function packOptions(dir: string): PackCommandOptions {
    return { command: "pack", dir, help: false };
  }

  // No renderer source at all, so dist/renderer.js and dist/pages/ have
  // nothing in this build that could overwrite them.
  function backendOnlyFiles(): Record<string, string> {
    const files = fixtureFiles();
    delete files[path.join("src", "renderer.tsx")];
    delete files[path.join("src", "pages", "home.tsx")];
    delete files[path.join("src", "pages", "types.d.ts")];
    delete files[path.join("src", "pages", "home.test.ts")];
    delete files[path.join("src", "widgets", "clock.ts")];
    files["package.json"] = `${JSON.stringify(
      {
        name: "@acme/fixture",
        version: "1.2.3",
        engines: { lore: ">=0.9.0-0 <1.0.0" },
        plugin: { main: "dist/main.js", access: [] },
      },
      null,
      2
    )}\n`;
    return files;
  }

  it("replaces the bundles and bundle directories it owns and keeps the rest of dist/", async () => {
    const pluginDir = pluginFixture({
      ...fixtureFiles(),
      [path.join("dist", "pages", "old.js")]: STALE_PAGE,
      [path.join("dist", "pages", "legacy", "nested.js")]: STALE_PAGE,
      [path.join("dist", "renderer.js")]: STALE_MAIN,
      [path.join("dist", "keep.txt")]: STALE_DIST_FILE,
      [path.join("dist", "vendor", "stale.html")]: STALE_VENDOR_HTML,
      [path.join("dist", "embedded", "stale.html")]: STALE_EMBEDDED_HTML,
    });

    await runBuild(buildOptions(pluginDir));

    const distDir = path.join(pluginDir, "dist");
    expect(existsSync(path.join(distDir, "pages", "old.js"))).toBe(false);
    // The directories go wholesale, so an unowned name nested inside one is
    // not spared the way a top-level one in dist/ is.
    expect(existsSync(path.join(distDir, "pages", "legacy"))).toBe(false);
    expect(existsSync(path.join(distDir, "pages", "home.js"))).toBe(true);
    expect(readFileSync(path.join(distDir, "main.js"), "utf8")).toContain(
      "module.exports"
    );
    expect(readFileSync(path.join(distDir, "keep.txt"), "utf8")).toBe(
      STALE_DIST_FILE
    );
    expect(
      readFileSync(path.join(distDir, "vendor", "stale.html"), "utf8")
    ).toBe(STALE_VENDOR_HTML);
    expect(
      readFileSync(path.join(distDir, "embedded", "stale.html"), "utf8")
    ).toBe(STALE_EMBEDDED_HTML);
    expect(stagingDirs(pluginDir)).toEqual([]);
  });

  it("removes an owned output whose tier no longer exists", async () => {
    const pluginDir = pluginFixture({
      ...backendOnlyFiles(),
      [path.join("dist", "renderer.js")]: STALE_MAIN,
      [path.join("dist", "renderer.js.map")]: STALE_MAIN,
      [path.join("dist", "pages", "old.js")]: STALE_PAGE,
    });

    await runBuild(buildOptions(pluginDir));

    const distDir = path.join(pluginDir, "dist");
    expect(existsSync(path.join(distDir, "renderer.js"))).toBe(false);
    expect(existsSync(path.join(distDir, "renderer.js.map"))).toBe(false);
    expect(existsSync(path.join(distDir, "pages"))).toBe(false);
    expect(existsSync(path.join(distDir, "main.js"))).toBe(true);
  });

  // The staged walk never sees this one — the tier is absent, so nothing is
  // staged at that path — but removeOwnedOutputs would still unlink the link.
  it("refuses a symlinked dist/renderer.js in a backend-only plugin and leaves the link and its target alone", async () => {
    const target = path.join(tempDir("lore-build-target-"), "target.js");
    writeFileSync(target, PRECIOUS_TARGET, "utf8");
    const pluginDir = pluginFixture(backendOnlyFiles());
    const distDir = path.join(pluginDir, "dist");
    mkdirSync(distDir, { recursive: true });
    symlinkSync(target, path.join(distDir, "renderer.js"), "file");

    const before = distSnapshot(pluginDir);
    const error = await rejection(runBuild(buildOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain("dist/renderer.js is a symbolic link");
    expect(distSnapshot(pluginDir)).toEqual(before);
    expect(lstatSync(path.join(distDir, "renderer.js")).isSymbolicLink()).toBe(
      true
    );
    expect(readFileSync(target, "utf8")).toBe(PRECIOUS_TARGET);
    expect(existsSync(path.join(distDir, "main.js"))).toBe(false);
    expect(stagingDirs(pluginDir)).toEqual([]);
  });

  // The removal is sequenced after the symlink walk, so a refusal is still the
  // no-op it was before anything was being removed.
  it("a symlink refusal still leaves a stale owned output in place", async () => {
    const target = path.join(tempDir("lore-build-target-"), "target.js");
    writeFileSync(target, PRECIOUS_TARGET, "utf8");
    const pluginDir = pluginFixture({
      ...fixtureFiles(),
      [path.join("dist", "keep.txt")]: STALE_DIST_FILE,
      [path.join("dist", "pages", "old.js")]: STALE_PAGE,
    });
    const distDir = path.join(pluginDir, "dist");
    symlinkSync(target, path.join(distDir, "main.js"), "file");

    const before = distSnapshot(pluginDir);
    const error = await rejection(runBuild(buildOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain("dist/main.js is a symbolic link");
    expect(distSnapshot(pluginDir)).toEqual(before);
    expect(readFileSync(path.join(distDir, "pages", "old.js"), "utf8")).toBe(
      STALE_PAGE
    );
    expect(readFileSync(target, "utf8")).toBe(PRECIOUS_TARGET);
    expect(stagingDirs(pluginDir)).toEqual([]);
  });

  it("pack no longer ships a stale page bundle after a rebuild", async () => {
    const pluginDir = pluginFixture({
      ...fixtureFiles(),
      [path.join("dist", "pages", "old.js")]: STALE_PAGE,
    });

    await runBuild(buildOptions(pluginDir));
    await runPack(packOptions(pluginDir));

    const zips = readdirSync(pluginDir).filter((name) => name.endsWith(".zip"));
    expect(zips).toHaveLength(1);

    // A zip stores its entry names uncompressed in both the local and the
    // central headers, so a byte search for a name answers whether the archive
    // ships it.
    const bytes = readFileSync(path.join(pluginDir, zips[0]));
    expect(bytes.includes("dist/pages/old.js")).toBe(false);
    expect(bytes.includes("dist/pages/home.js")).toBe(true);
  });
});

// The manifest declares where the host looks for each tier, and build is the
// only thing that decides where they land; a mismatch builds clean and fails
// at load, so it is refused before the first write.
describe("runBuild manifest checks", () => {
  function fixtureWithPackageJson(pkg: unknown): string {
    const files = fixtureFiles();
    files["package.json"] = `${JSON.stringify(pkg, null, 2)}\n`;
    return pluginFixture(files);
  }

  it("refuses an engines.lore that is not a semver range", async () => {
    const pluginDir = fixtureWithPackageJson({
      name: "@acme/fixture",
      version: "1.2.3",
      engines: { lore: "banana" },
      plugin: {
        main: "dist/main.js",
        renderer: "dist/renderer.js",
        access: [],
      },
    });

    const error = await rejection(runBuild(buildOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain('"engines.lore"');
    expect(error.message).toContain('(got "banana")');
    expect(existsSync(path.join(pluginDir, "dist"))).toBe(false);
  });

  it("refuses a plugin.main that is not where build writes the main tier", async () => {
    const pluginDir = fixtureWithPackageJson({
      name: "@acme/fixture",
      version: "1.2.3",
      engines: { lore: ">=0.9.0-0 <1.0.0" },
      plugin: {
        main: "lib/index.js",
        renderer: "dist/renderer.js",
        access: [],
      },
    });

    const error = await rejection(runBuild(buildOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain('"plugin.main"');
    expect(error.message).toContain("lib/index.js");
    expect(existsSync(path.join(pluginDir, "dist"))).toBe(false);
  });

  it("refuses a renderer source the manifest leaves undeclared", async () => {
    const pluginDir = fixtureWithPackageJson({
      name: "@acme/fixture",
      version: "1.2.3",
      engines: { lore: ">=0.9.0-0 <1.0.0" },
      plugin: { main: "dist/main.js", access: [] },
    });

    const error = await rejection(runBuild(buildOptions(pluginDir)));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain('"plugin.renderer"');
    expect(error.message).toContain("(got undefined)");
    expect(existsSync(path.join(pluginDir, "dist"))).toBe(false);
  });
});

describe("runBuild type check", () => {
  function typecheckOptions(dir: string): BuildCommandOptions {
    return { command: "build", dir, help: false, typecheck: true };
  }

  it(
    "bundles a plugin whose sources check clean against its tsconfig",
    async () => {
      const pluginDir = typedFixture();

      await runBuild(typecheckOptions(pluginDir));

      expect(existsSync(path.join(pluginDir, "dist", "main.js"))).toBe(true);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it.each([
    { source: "renderer.tsx", relPath: path.join("src", "renderer.tsx") },
    { source: "main.ts", relPath: path.join("src", "main.ts") },
  ])(
    "refuses a type error in $source, names it on stderr and writes no dist/",
    async ({ source, relPath }) => {
      const pluginDir = typedFixture(brokenTypedFiles(relPath));
      const stderr = captureConsoleError();

      const error = await rejection(runBuild(typecheckOptions(pluginDir)));

      expect(error).toBeInstanceOf(CliCommandError);
      expect(error.message).toMatch(/Type check failed with 1 error\(s\)/);
      expect(stderr()).toContain(source);
      expect(stderr()).toContain("TS2322");
      expect(existsSync(path.join(pluginDir, "dist"))).toBe(false);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "bundles the same broken sources under --no-typecheck without diagnostics",
    async () => {
      const pluginDir = typedFixture(
        brokenTypedFiles(path.join("src", "renderer.tsx"))
      );
      const stderr = captureConsoleError();

      await runBuild(buildOptions(pluginDir));

      expect(existsSync(path.join(pluginDir, "dist", "renderer.js"))).toBe(
        true
      );
      expect(stderr()).not.toContain("TS2322");
    },
    TYPECHECK_TIMEOUT_MS
  );

  // The check has to come before the first write, not merely before the
  // bundle: a rebuild that fails must leave the installed dist/ loadable.
  it(
    "leaves an existing dist/ untouched when the check fails",
    async () => {
      const stale = "old\n";
      const pluginDir = typedFixture({
        ...brokenTypedFiles(path.join("src", "main.ts")),
        [path.join("dist", "stale.txt")]: stale,
      });
      captureConsoleError();

      const error = await rejection(runBuild(typecheckOptions(pluginDir)));

      expect(error).toBeInstanceOf(CliCommandError);
      expect(
        readFileSync(path.join(pluginDir, "dist", "stale.txt"), "utf8")
      ).toBe(stale);
      expect(existsSync(path.join(pluginDir, "dist", "main.js"))).toBe(false);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "names the tsconfig.json it looked for and writes no dist/",
    async () => {
      const files = typedFixtureFiles();
      delete files["tsconfig.json"];
      const pluginDir = typedFixture(files);

      const error = await rejection(runBuild(typecheckOptions(pluginDir)));

      expect(error).toBeInstanceOf(CliCommandError);
      expect(error.message).toContain(path.join(pluginDir, "tsconfig.json"));
      expect(existsSync(path.join(pluginDir, "dist"))).toBe(false);
    },
    TYPECHECK_TIMEOUT_MS
  );
});

describe("edsIconBarrelPlugin", () => {
  function fakeEdsRoot(icons: readonly string[]): string {
    const dir = tempDir("lore-eds-");
    const edsDir = path.join(dir, "node_modules", "@epicgames", "eds-react");
    mkdirSync(path.join(edsDir, "dist", "icons"), { recursive: true });
    writeFileSync(
      path.join(edsDir, "package.json"),
      JSON.stringify({
        name: "@epicgames/eds-react",
        version: "0.0.0-fixture",
      }),
      "utf8"
    );
    const barrel = icons
      .map((icon) => `export { ${icon} } from './icons/${icon}.js';`)
      .join("\n");
    writeFileSync(path.join(edsDir, "dist", "index.js"), barrel, "utf8");
    for (const icon of icons) {
      writeFileSync(
        path.join(edsDir, "dist", "icons", `${icon}.js`),
        `export const ${icon} = () => null;\n`,
        "utf8"
      );
    }
    return dir;
  }

  async function bundleIconImport(
    specifier: string,
    searchFrom: readonly string[]
  ): Promise<string> {
    const entry = path.join(tempDir("lore-icon-"), "entry.js");
    writeFileSync(
      entry,
      `import Icon from "${specifier}";\nexport default Icon;\n`,
      "utf8"
    );

    const result = await esbuild({
      entryPoints: [entry],
      bundle: true,
      format: "esm",
      write: false,
      logLevel: "silent",
      external: ["@epicgames/eds-react"],
      plugins: [edsIconBarrelPlugin(searchFrom)],
    });

    return result.outputFiles?.[0]?.text ?? "";
  }

  it("rewrites a real icon to a named import off the barrel", async () => {
    const output = await bundleIconImport(
      "@epicgames/eds-react/icons/PlusIcon",
      [fakeEdsRoot(["PlusIcon"])]
    );

    expect(output).toContain('from "@epicgames/eds-react"');
    expect(output).not.toContain("@epicgames/eds-react/icons/");
  });

  it("fails the build on an icon the resolvable barrel does not export", async () => {
    await expect(
      bundleIconImport("@epicgames/eds-react/icons/Nope", [
        fakeEdsRoot(["PlusIcon"]),
      ])
    ).rejects.toThrow(/is not an icon/);
  });

  // Host-provided and externalized, so an out-of-tree plugin normally has no
  // copy to verify against; refusing to build there would be wrong.
  it("rewrites unverified icons when no EDS is resolvable", async () => {
    const output = await bundleIconImport("@epicgames/eds-react/icons/Nope", [
      tempDir("lore-no-eds-"),
    ]);

    expect(output).toContain('from "@epicgames/eds-react"');
  });
});
