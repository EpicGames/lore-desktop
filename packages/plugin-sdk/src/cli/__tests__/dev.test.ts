// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CliCommandError } from "../args";
import {
  captureConsoleError,
  FIXTURE_PACKAGE_JSON,
  MAIN_TS,
  rejection,
  removeTempDirs,
  RENDERER_TSX,
  silenceLog,
  TYPECHECK_TIMEOUT_MS,
  typedFixture,
  typedFixtureFiles,
  writeFiles,
  WRONG_TYPE_LINE,
} from "./pluginFixture";
import { runDev } from "../commands/dev";

import type { DevCommandOptions } from "../args";
import type { DevSession, WatchFn } from "../commands/dev";

const FIXTURE_ID = "@acme/fixture";

const NEW_MARKER = "fixture-marker-after-rebuild";

const SECOND_MARKER = "fixture-marker-after-the-fix";

// Declares a main tier build never writes, which assertDeclaredOutputs refuses
// before the first write.
const MISDECLARED_PACKAGE_JSON = FIXTURE_PACKAGE_JSON.replace(
  '"dist/main.js"',
  '"dist/other.js"'
);

const BROKEN_RENDERER_TSX = "export default (;\n";

// Resolves as typescript but carries only a version string, which is the shape
// TypeScript 7 publishes for the default entry point.
const FAKE_TYPESCRIPT = {
  "package.json": `${JSON.stringify({
    name: "typescript",
    version: "0.0.0-fake",
    main: "./fake.js",
  })}\n`,
  "fake.js": 'module.exports = { version: "7.0.0" };\n',
};

// Long enough for a debounce of 20 ms to have fired and a rebuild to have been
// logged, so "nothing happened" is a real observation rather than a race.
const SETTLE_MS = 150;

const sessions: DevSession[] = [];

beforeEach(silenceLog);

afterEach(() => {
  for (const session of sessions.splice(0)) {
    session.close();
  }
  vi.restoreAllMocks();
  removeTempDirs();
});

function devOptions(dir: string, typecheck = false): DevCommandOptions {
  return { command: "dev", dir, help: false, typecheck };
}

interface RecordedWatch {
  readonly target: string;
  readonly recursive: boolean;
  readonly onChange: (filename: string | null) => void;
  closed: boolean;
}

function fakeWatch(): {
  readonly watch: WatchFn;
  readonly calls: RecordedWatch[];
} {
  const calls: RecordedWatch[] = [];

  const watch: WatchFn = (target, options, onChange) => {
    const record: RecordedWatch = {
      target,
      recursive: options.recursive,
      onChange,
      closed: false,
    };
    calls.push(record);

    return {
      close(): void {
        record.closed = true;
      },
    };
  };

  return { watch, calls };
}

function watcherFor(
  calls: readonly RecordedWatch[],
  target: string
): RecordedWatch {
  const record = calls.find((call) => call.target === target);
  if (record === undefined) {
    throw new Error(`no watcher was armed for ${target}`);
  }

  return record;
}

// Sorted so the assertion is order-insensitive, and target and recursive flag
// are one string so a recursive watch on the wrong directory cannot pass.
function targetSignatures(calls: readonly RecordedWatch[]): string[] {
  return calls
    .map((call) => `${call.target} recursive=${String(call.recursive)}`)
    .sort();
}

function recursiveOn(dir: string, subdir: string): string {
  return `${path.join(dir, subdir)} recursive=true`;
}

function logLines(): string[] {
  return vi.mocked(console.log).mock.calls.map((args) => args.join(" "));
}

function rebuiltLines(): number {
  return logLines().filter((line) => line.includes("rebuilt ")).length;
}

function collectFiles(
  dir: string,
  prefix: string,
  into: Record<string, Buffer>
): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const absPath = path.join(dir, entry.name);
    const relPath = prefix === "" ? entry.name : `${prefix}/${entry.name}`;

    if (entry.isDirectory()) {
      collectFiles(absPath, relPath, into);
      continue;
    }

    into[relPath] = readFileSync(absPath);
  }
}

function snapshotDist(pluginDir: string): Record<string, Buffer> {
  // Keys are file names under dist/, hence the null prototype.
  const snapshot: Record<string, Buffer> = Object.create(null);
  collectFiles(path.join(pluginDir, "dist"), "", snapshot);
  return snapshot;
}

function expectSameDist(
  actual: Record<string, Buffer>,
  expected: Record<string, Buffer>
): void {
  expect(Object.keys(actual).sort()).toEqual(Object.keys(expected).sort());
  for (const [relPath, contents] of Object.entries(expected)) {
    expect(actual[relPath]?.equals(contents)).toBe(true);
  }
}

async function settle(): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(() => {
      resolve();
    }, SETTLE_MS);
  });
}

function writeMarker(pluginDir: string, marker: string): void {
  writeFileSync(
    path.join(pluginDir, "src", "util.ts"),
    `export const MARKER = "${marker}";\n`,
    "utf8"
  );
}

// resources/ contents are flattened into dist/, so this lands at
// dist/embedded/<name> once a build picks the directory up.
function writeResource(
  pluginDir: string,
  name: string,
  marker: string
): string {
  const target = path.join(pluginDir, "resources", "embedded", name);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, `<!doctype html><title>${marker}</title>\n`, "utf8");
  return target;
}

// Every armed watch stays in `calls`, so arming twice is counted, not implied.
function resourcesSignatures(
  calls: readonly RecordedWatch[],
  dir: string
): string[] {
  return targetSignatures(calls).filter(
    (signature) => signature === recursiveOn(dir, "resources")
  );
}

function mainBundle(pluginDir: string): string {
  return readFileSync(path.join(pluginDir, "dist", "main.js"), "utf8");
}

function typescriptLink(pluginDir: string): string {
  return path.join(pluginDir, "node_modules", "typescript");
}

async function startDev(
  options: DevCommandOptions,
  watch: WatchFn,
  debounceMs?: number
): Promise<DevSession> {
  const session = await runDev(options, { watch, debounceMs });
  sessions.push(session);
  return session;
}

describe("runDev", () => {
  it(
    "builds once on start and reports what it is watching",
    async () => {
      const dir = typedFixture();
      const { watch } = fakeWatch();

      await startDev(devOptions(dir), watch);

      expect(mainBundle(dir)).toContain("module.exports");

      const lines = logLines();
      const watching = lines.findIndex(
        (line) => line.includes(`watching ${dir}`) && line.includes("Ctrl-C")
      );
      expect(watching).toBeGreaterThanOrEqual(0);

      // A bundle that throws when the host imports it builds green here, so the
      // hint is the only thing pointing the author at where it does fail. After
      // the watching line, or it scrolls past before the loop says it started.
      const hint = lines.findIndex((line) =>
        line.includes("Lore Desktop reloads a linked plugin when dist/ changes")
      );
      expect(hint).toBeGreaterThan(watching);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "arms watchers on src, resources, vendor and the plugin dir",
    async () => {
      const dir = typedFixture();
      const { watch, calls } = fakeWatch();

      await startDev(devOptions(dir), watch);

      expect(targetSignatures(calls)).toEqual(
        [
          `${dir} recursive=false`,
          recursiveOn(dir, "src"),
          recursiveOn(dir, "resources"),
          recursiveOn(dir, "vendor"),
        ].sort()
      );

      const bare = typedFixtureFiles();
      delete bare[path.join("resources", "embedded", "summary.html")];
      delete bare[path.join("vendor", "index.html")];
      const bareDir = typedFixture(bare);
      const second = fakeWatch();

      await startDev(devOptions(bareDir), second.watch);

      expect(targetSignatures(second.calls)).toEqual(
        [`${bareDir} recursive=false`, recursiveOn(bareDir, "src")].sort()
      );
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "rebuilds after a source change",
    async () => {
      const dir = typedFixture();
      const { watch } = fakeWatch();
      const session = await startDev(devOptions(dir), watch);

      writeMarker(dir, NEW_MARKER);
      await session.rebuild();

      expect(mainBundle(dir)).toContain(NEW_MARKER);
      expect(
        logLines().filter((line) => line.includes(`rebuilt ${FIXTURE_ID} in`))
      ).toHaveLength(1);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "leaves dist/ byte-identical on a type error, stays alive and rebuilds on the fix",
    async () => {
      const dir = typedFixture();
      const { watch } = fakeWatch();
      const session = await startDev(devOptions(dir, true), watch);
      const before = snapshotDist(dir);

      appendFileSync(path.join(dir, "src", "main.ts"), WRONG_TYPE_LINE, "utf8");
      const stderr = captureConsoleError();

      await expect(session.rebuild()).resolves.toBeUndefined();

      expect(stderr()).toContain("TS2322");
      expect(stderr()).toContain("❌");
      expectSameDist(snapshotDist(dir), before);

      writeFileSync(path.join(dir, "src", "main.ts"), MAIN_TS, "utf8");
      writeMarker(dir, SECOND_MARKER);
      await session.rebuild();

      expect(mainBundle(dir)).toContain(SECOND_MARKER);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "reports a manifest refusal on rebuild and keeps the loop alive",
    async () => {
      const dir = typedFixture();
      const { watch } = fakeWatch();
      const session = await startDev(devOptions(dir), watch);
      const before = snapshotDist(dir);
      const manifestPath = path.join(dir, "package.json");

      writeFileSync(manifestPath, MISDECLARED_PACKAGE_JSON, "utf8");
      const stderr = captureConsoleError();

      await expect(session.rebuild()).resolves.toBeUndefined();

      expect(stderr()).toContain("plugin.main");
      expect(stderr()).toContain("❌");
      expect(rebuiltLines()).toBe(0);
      expectSameDist(snapshotDist(dir), before);

      writeFileSync(manifestPath, FIXTURE_PACKAGE_JSON, "utf8");
      await session.rebuild();

      expect(rebuiltLines()).toBe(1);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "reports an esbuild failure on rebuild, leaves dist/ intact and rebuilds on the fix",
    async () => {
      const dir = typedFixture();
      const { watch } = fakeWatch();
      const session = await startDev(devOptions(dir), watch);
      const before = snapshotDist(dir);

      // A later tier is the one broken deliberately: the main tier has already
      // built by then, so an untouched dist/ proves the tiers are staged
      // elsewhere and not merely that the first one failed early.
      writeFileSync(
        path.join(dir, "src", "renderer.tsx"),
        BROKEN_RENDERER_TSX,
        "utf8"
      );
      const stderr = captureConsoleError();

      await expect(session.rebuild()).resolves.toBeUndefined();

      expect(stderr()).toContain("Build failed.");
      expect(stderr()).toContain("❌");
      expectSameDist(snapshotDist(dir), before);
      expect(rebuiltLines()).toBe(0);

      writeFileSync(
        path.join(dir, "src", "renderer.tsx"),
        RENDERER_TSX,
        "utf8"
      );
      writeMarker(dir, SECOND_MARKER);
      await session.rebuild();

      expect(mainBundle(dir)).toContain(SECOND_MARKER);
    },
    TYPECHECK_TIMEOUT_MS
  );

  // Node pins the first `typescript` it resolves for the life of the process
  // (its package.json reader cache is not evictable), so a running dev session
  // can only meet an unsupported compiler on its first build — the shell path.
  it(
    "refuses an unsupported typescript on the first build as a CliCommandError, not a TypeError",
    async () => {
      const dir = typedFixture();
      const link = typescriptLink(dir);
      rmSync(link);
      writeFiles(link, FAKE_TYPESCRIPT);
      const { watch, calls } = fakeWatch();

      const error = await rejection(runDev(devOptions(dir, true), { watch }));

      expect(error).toBeInstanceOf(CliCommandError);
      expect(error).not.toBeInstanceOf(TypeError);
      expect(error.message).toContain("TypeScript 5.x");
      expect(error.message).toContain("7.0.0");
      expect(error.message).toContain("--no-typecheck");
      expect(error.message).toContain("fake.js");
      expect(error.message).toContain("getParsedCommandLineOfConfigFile");
      expect(calls).toHaveLength(0);
      expect(existsSync(path.join(dir, "dist"))).toBe(false);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "coalesces a burst of change events into one rebuild",
    async () => {
      const dir = typedFixture();
      const { watch, calls } = fakeWatch();
      await startDev(devOptions(dir), watch, 20);

      const src = watcherFor(calls, path.join(dir, "src"));
      for (let fired = 0; fired < 5; fired += 1) {
        src.onChange("util.ts");
      }

      await vi.waitFor(() => expect(rebuiltLines()).toBe(1), {
        timeout: TYPECHECK_TIMEOUT_MS,
      });
      await settle();

      expect(rebuiltLines()).toBe(1);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "ignores root-dir events for files other than package.json and tsconfig.json",
    async () => {
      const dir = typedFixture();
      const { watch, calls } = fakeWatch();
      await startDev(devOptions(dir), watch, 20);

      const root = watcherFor(calls, dir);
      root.onChange("README.md");
      await settle();

      expect(rebuiltLines()).toBe(0);

      root.onChange("package.json");

      await vi.waitFor(() => expect(rebuiltLines()).toBe(1), {
        timeout: TYPECHECK_TIMEOUT_MS,
      });
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "arms a recursive watcher and rebuilds when resources/ appears after start",
    async () => {
      const bare = typedFixtureFiles();
      delete bare[path.join("resources", "embedded", "summary.html")];
      delete bare[path.join("vendor", "index.html")];
      const dir = typedFixture(bare);
      const { watch, calls } = fakeWatch();
      const session = await startDev(devOptions(dir), watch, 20);

      expect(resourcesSignatures(calls, dir)).toHaveLength(0);

      const source = writeResource(dir, "late.html", NEW_MARKER);
      watcherFor(calls, dir).onChange("resources");

      await vi.waitFor(() => expect(rebuiltLines()).toBe(1), {
        timeout: TYPECHECK_TIMEOUT_MS,
      });

      expect(resourcesSignatures(calls, dir)).toHaveLength(1);
      const copied = path.join(dir, "dist", "embedded", "late.html");
      expect(existsSync(copied)).toBe(true);
      expect(readFileSync(copied, "utf8")).toContain(NEW_MARKER);

      // The watcher armed after start has to carry changes like any other, or
      // only the directory's first appearance would ever rebuild.
      writeFileSync(
        source,
        `<!doctype html><title>${SECOND_MARKER}</title>\n`,
        "utf8"
      );
      watcherFor(calls, path.join(dir, "resources")).onChange(
        path.join("embedded", "late.html")
      );

      await vi.waitFor(() => expect(rebuiltLines()).toBe(2), {
        timeout: TYPECHECK_TIMEOUT_MS,
      });

      expect(readFileSync(copied, "utf8")).toContain(SECOND_MARKER);

      // close() walks the same keyed record arming did, so a watcher armed
      // after start is closed too rather than outliving the session.
      session.close();

      expect(calls.every((call) => call.closed)).toBe(true);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "reconciles every watched directory on a root event with no filename",
    async () => {
      const bare = typedFixtureFiles();
      delete bare[path.join("resources", "embedded", "summary.html")];
      delete bare[path.join("vendor", "index.html")];
      const dir = typedFixture(bare);
      const { watch, calls } = fakeWatch();
      await startDev(devOptions(dir), watch, 20);

      writeResource(dir, "late.html", NEW_MARKER);
      watcherFor(calls, dir).onChange(null);

      await vi.waitFor(() => expect(rebuiltLines()).toBe(1), {
        timeout: TYPECHECK_TIMEOUT_MS,
      });

      expect(resourcesSignatures(calls, dir)).toHaveLength(1);
      // Reconciling every name is not arming every name: vendor/ still does
      // not exist.
      expect(targetSignatures(calls)).not.toContain(recursiveOn(dir, "vendor"));
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "ignores a root event for a watched name that is not a directory, and does not arm twice",
    async () => {
      const bare = typedFixtureFiles();
      delete bare[path.join("resources", "embedded", "summary.html")];
      const dir = typedFixture(bare);
      const { watch, calls } = fakeWatch();
      await startDev(devOptions(dir), watch, 20);

      const root = watcherFor(calls, dir);
      root.onChange("resources");
      await settle();

      expect(resourcesSignatures(calls, dir)).toHaveLength(0);
      expect(rebuiltLines()).toBe(0);

      // Present but not a directory: fs.watch would arm on it and report
      // nothing the build cares about.
      const asFile = path.join(dir, "resources");
      writeFileSync(asFile, "not a directory\n", "utf8");
      root.onChange("resources");
      await settle();

      expect(resourcesSignatures(calls, dir)).toHaveLength(0);
      expect(rebuiltLines()).toBe(0);

      rmSync(asFile);
      writeResource(dir, "late.html", NEW_MARKER);
      root.onChange("resources");
      root.onChange("resources");

      await vi.waitFor(() => expect(rebuiltLines()).toBe(1), {
        timeout: TYPECHECK_TIMEOUT_MS,
      });

      expect(resourcesSignatures(calls, dir)).toHaveLength(1);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "disarms a watcher whose directory was removed and re-arms when it comes back",
    async () => {
      const dir = typedFixture();
      const { watch, calls } = fakeWatch();
      await startDev(devOptions(dir), watch, 20);

      const resourcesDir = path.join(dir, "resources");
      const first = watcherFor(calls, resourcesDir);
      rmSync(resourcesDir, { recursive: true, force: true });

      const root = watcherFor(calls, dir);
      root.onChange("resources");

      await vi.waitFor(() => expect(rebuiltLines()).toBe(1), {
        timeout: TYPECHECK_TIMEOUT_MS,
      });

      expect(first.closed).toBe(true);

      writeResource(dir, "back.html", SECOND_MARKER);
      root.onChange("resources");

      await vi.waitFor(() => expect(rebuiltLines()).toBe(2), {
        timeout: TYPECHECK_TIMEOUT_MS,
      });

      expect(resourcesSignatures(calls, dir)).toHaveLength(2);
      expect(
        calls.filter((call) => call.target === resourcesDir).at(-1)?.closed
      ).toBe(false);
      expect(
        readFileSync(path.join(dir, "dist", "embedded", "back.html"), "utf8")
      ).toContain(SECOND_MARKER);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "closes every watcher on close() and ignores later events",
    async () => {
      const dir = typedFixture();
      const { watch, calls } = fakeWatch();
      const session = await startDev(devOptions(dir), watch, 20);

      session.close();

      expect(calls).not.toHaveLength(0);
      expect(calls.every((call) => call.closed)).toBe(true);

      watcherFor(calls, path.join(dir, "src")).onChange("util.ts");
      await settle();

      expect(rebuiltLines()).toBe(0);
      expect(() => {
        session.close();
      }).not.toThrow();
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "rejects a fatal first build and arms no watcher",
    async () => {
      const files = typedFixtureFiles();
      delete files["package.json"];
      const dir = typedFixture(files);
      const { watch, calls } = fakeWatch();

      await expect(runDev(devOptions(dir), { watch })).rejects.toBeInstanceOf(
        CliCommandError
      );

      expect(calls).toHaveLength(0);
    },
    TYPECHECK_TIMEOUT_MS
  );
});
