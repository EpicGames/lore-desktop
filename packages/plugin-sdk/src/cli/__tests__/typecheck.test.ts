// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { CliCommandError } from "../args";
import { resolveTypeScript, typeCheck } from "../typecheck";
import {
  captureConsoleError,
  linkTypedDeps,
  removeTempDirs,
  tempDir,
  TYPECHECK_TIMEOUT_MS,
} from "./pluginFixture";

// Every fixture needs the compiler plus the typings its sources import; @types
// react/node come from the workspace install rather than a fixture-local one.
const FIXTURE_DEPS = ["typescript", "@types/node", "react", "@types/react"];

const BASE_COMPILER_OPTIONS = {
  target: "ES2022",
  module: "ESNext",
  moduleResolution: "bundler",
  lib: ["ES2022", "DOM"],
  jsx: "react-jsx",
  types: ["node"],
  noEmit: true,
  strict: true,
  skipLibCheck: true,
  esModuleInterop: true,
  isolatedModules: true,
};

const PACKAGE_JSON = `${JSON.stringify(
  { name: "@acme/typecheck-fixture", version: "0.0.1" },
  null,
  2
)}\n`;

const FAKE_TYPESCRIPT_PACKAGE_JSON = `${JSON.stringify(
  { name: "typescript", version: "0.0.0-fake", main: "./fake.js" },
  null,
  2
)}\n`;

const MAIN_TS = `import nodePath from "node:path";

export const SEP: string = nodePath.sep;
`;

const MAIN_TS_BROKEN = `import nodePath from "node:path";

export const SEP: number = nodePath.sep;
`;

const RENDERER_TSX = `import { useState } from "react";

export default function Fixture() {
  const [n] = useState(0);
  return <span data-n={n} />;
}
`;

const RENDERER_TSX_BROKEN = `import { useState } from "react";

export const WRONG: number = "x";

export default function Fixture() {
  const [n] = useState(0);
  return <span data-n={n} />;
}
`;

const IMPLICIT_ANY_TS = `export function identity(x) {
  return x;
}
`;

const ASSIGNMENT_ERROR = "Type 'string' is not assignable to type 'number'";

const MISSING_EXTENDS_TSCONFIG = `{
  "extends": "./does-not-exist.json",
  "include": ["src/**/*"]
}
`;

// Deliberately holds nothing the check could find in tsconfig.json itself, so
// a pass or failure here can only come from the extended file being read.
const EXTENDING_TSCONFIG = `{
  "extends": "./tsconfig.base.json",
  "compilerOptions": { "noEmit": true },
  "include": ["src/**/*"]
}
`;

// skipLibCheck is not under test but @types/node is loaded here without the
// DOM lib, and a lib-internal diagnostic would be counted as a source error.
function baseTsconfigText(strict: boolean): string {
  return `${JSON.stringify(
    {
      compilerOptions: {
        strict,
        noImplicitAny: strict,
        module: "ESNext",
        moduleResolution: "bundler",
        lib: ["ES2022"],
        types: ["node"],
        skipLibCheck: true,
      },
    },
    null,
    2
  )}\n`;
}

function tsconfigText(overrides: Record<string, unknown> = {}): string {
  return `${JSON.stringify(
    {
      compilerOptions: { ...BASE_COMPILER_OPTIONS, ...overrides },
      include: ["src/**/*"],
      exclude: ["dist", "node_modules"],
    },
    null,
    2
  )}\n`;
}

afterEach(() => {
  vi.restoreAllMocks();
  removeTempDirs();
});

function writeFiles(dir: string, files: Record<string, string>): void {
  for (const [relPath, contents] of Object.entries(files)) {
    const absPath = path.join(dir, relPath);
    mkdirSync(path.dirname(absPath), { recursive: true });
    writeFileSync(absPath, contents, "utf8");
  }
}

function pluginFixture(files: Record<string, string>): string {
  const dir = tempDir("lore-typecheck-");
  writeFiles(dir, files);
  linkTypedDeps(dir, FIXTURE_DEPS);
  return dir;
}

function cleanFixtureFiles(): Record<string, string> {
  return {
    "package.json": PACKAGE_JSON,
    "tsconfig.json": tsconfigText(),
    [path.join("src", "main.ts")]: MAIN_TS,
    [path.join("src", "renderer.tsx")]: RENDERER_TSX,
  };
}

// A stand-in install rather than a second real one: resolvable and loadable,
// but exposing no compiler API — the shape a TypeScript 7 install resolves to.
// typeCheck reads the version off the module's exports rather than
// package.json, so omitting exportedVersion is what exercises "unknown".
function writeFakeTypeScript(dir: string, exportedVersion?: string): string {
  const relDir = path.join("node_modules", "typescript");
  const exported =
    exportedVersion === undefined ? "{}" : `{ version: "${exportedVersion}" }`;

  writeFiles(dir, {
    [path.join(relDir, "package.json")]: FAKE_TYPESCRIPT_PACKAGE_JSON,
    [path.join(relDir, "fake.js")]: `module.exports = ${exported};\n`,
  });

  // require.resolve reports realpaths, and macOS temp dirs live under the
  // /var -> /private/var symlink.
  return realpathSync(path.join(dir, relDir, "fake.js"));
}

// Returns the thrown error so its type and message can both be asserted;
// throws loudly on a clean return so a silently-passing check cannot pass.
function thrown(run: () => void): Error {
  try {
    run();
  } catch (error) {
    return error as Error;
  }

  throw new Error("expected typeCheck to throw, but it returned");
}

describe("resolveTypeScript", () => {
  it("returns null when no search dir can resolve typescript", () => {
    expect(resolveTypeScript([tempDir("lore-typecheck-empty-")])).toBeNull();
  });

  it("skips a search dir without typescript and keeps looking", () => {
    const empty = tempDir("lore-typecheck-empty-");
    const installed = pluginFixture({ "package.json": PACKAGE_JSON });

    const resolved = resolveTypeScript([empty, installed]);

    expect(resolved).toContain("typescript");
    expect(resolveTypeScript([installed, empty])).toBe(resolved);
  });

  it("prefers the earliest search dir that has typescript", () => {
    const first = tempDir("lore-typecheck-fake-");
    const fakeEntry = writeFakeTypeScript(first);
    const second = pluginFixture({ "package.json": PACKAGE_JSON });

    expect(resolveTypeScript([first, second])).toBe(fakeEntry);
    expect(resolveTypeScript([second, first])).not.toBe(fakeEntry);
  });
});

describe("typeCheck", () => {
  it(
    "passes a plugin whose sources type-check",
    () => {
      const dir = pluginFixture(cleanFixtureFiles());

      expect(() => typeCheck(dir, [dir])).not.toThrow();
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "reports a type error in a .tsx source and fails",
    () => {
      const dir = pluginFixture({
        ...cleanFixtureFiles(),
        [path.join("src", "renderer.tsx")]: RENDERER_TSX_BROKEN,
      });
      const stderr = captureConsoleError();

      const error = thrown(() => typeCheck(dir, [dir]));

      expect(error).toBeInstanceOf(CliCommandError);
      expect(error.message).toMatch(/Type check failed with 1 error\(s\)/);
      expect(stderr()).toContain("renderer.tsx");
      expect(stderr()).toContain("TS2322");
      expect(stderr()).toContain(ASSIGNMENT_ERROR);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "reports a type error in a .ts source and fails",
    () => {
      const dir = pluginFixture({
        ...cleanFixtureFiles(),
        [path.join("src", "main.ts")]: MAIN_TS_BROKEN,
      });
      const stderr = captureConsoleError();

      const error = thrown(() => typeCheck(dir, [dir]));

      expect(error).toBeInstanceOf(CliCommandError);
      expect(error.message).toMatch(/Type check failed with 1 error\(s\)/);
      expect(stderr()).toContain("main.ts");
      expect(stderr()).toContain("TS2322");
      expect(stderr()).toContain(ASSIGNMENT_ERROR);
    },
    TYPECHECK_TIMEOUT_MS
  );

  it(
    "honours the author's compiler options rather than its own",
    () => {
      const lenient = pluginFixture({
        "package.json": PACKAGE_JSON,
        "tsconfig.json": tsconfigText({ strict: false }),
        [path.join("src", "main.ts")]: IMPLICIT_ANY_TS,
      });

      expect(() => typeCheck(lenient, [lenient])).not.toThrow();

      const strict = pluginFixture({
        "package.json": PACKAGE_JSON,
        "tsconfig.json": tsconfigText({ strict: true }),
        [path.join("src", "main.ts")]: IMPLICIT_ANY_TS,
      });

      // The strict run prints diagnostics; keep them out of the test output.
      captureConsoleError();

      expect(() => typeCheck(strict, [strict])).toThrow(CliCommandError);
    },
    TYPECHECK_TIMEOUT_MS
  );

  // The author's options are honoured, but emit is not one of them: the check
  // runs during build, before the bundler writes dist/.
  it(
    "does not emit even when the author's tsconfig asks it to",
    () => {
      const dir = pluginFixture({
        ...cleanFixtureFiles(),
        "tsconfig.json": tsconfigText({ noEmit: false, outDir: "./out" }),
      });

      expect(() => typeCheck(dir, [dir])).not.toThrow();

      expect(existsSync(path.join(dir, "out"))).toBe(false);
      const sources = readdirSync(path.join(dir, "src"));
      expect(sources.some((entry) => entry.endsWith(".js"))).toBe(false);
    },
    TYPECHECK_TIMEOUT_MS
  );

  // A plugin sharing one base config across a monorepo is the common case, and
  // ignoring `extends` would silently check against compiler defaults instead.
  it(
    "reads compiler options the config inherits through extends",
    () => {
      const strict = pluginFixture({
        "package.json": PACKAGE_JSON,
        "tsconfig.base.json": baseTsconfigText(true),
        "tsconfig.json": EXTENDING_TSCONFIG,
        [path.join("src", "main.ts")]: IMPLICIT_ANY_TS,
      });
      const stderr = captureConsoleError();

      const error = thrown(() => typeCheck(strict, [strict]));

      expect(error).toBeInstanceOf(CliCommandError);
      expect(error.message).toMatch(/Type check failed with 1 error\(s\)/);
      expect(stderr()).toContain("TS7006");

      const lenient = pluginFixture({
        "package.json": PACKAGE_JSON,
        "tsconfig.base.json": baseTsconfigText(false),
        "tsconfig.json": EXTENDING_TSCONFIG,
        [path.join("src", "main.ts")]: IMPLICIT_ANY_TS,
      });

      expect(() => typeCheck(lenient, [lenient])).not.toThrow();
    },
    TYPECHECK_TIMEOUT_MS
  );

  // A config the compiler refuses has to be named as a config failure: the
  // build stops here, before the bundler has written anything to dist/.
  it("names the config when the compiler rejects an option value", () => {
    const dir = pluginFixture({
      "package.json": PACKAGE_JSON,
      "tsconfig.json": tsconfigText({ target: "nonsense" }),
      [path.join("src", "main.ts")]: MAIN_TS,
    });
    const stderr = captureConsoleError();

    const error = thrown(() => typeCheck(dir, [dir]));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toMatch(
      /Reading .*tsconfig\.json failed with \d+ error\(s\)/
    );
    expect(stderr()).toMatch(/error TS\d+/);
    expect(stderr()).toContain("tsconfig.json");
  });

  // TypeScript recovers from broken JSON and parks the syntax error on the
  // config source file rather than in `errors`; without reading it the check
  // would run against a config with `include` silently dropped.
  it("refuses a tsconfig.json that is not valid JSON", () => {
    const dir = pluginFixture({
      "package.json": PACKAGE_JSON,
      "tsconfig.json": '{ "compilerOptions": { "strict": true, }\n',
      [path.join("src", "main.ts")]: MAIN_TS,
    });
    const stderr = captureConsoleError();

    const error = thrown(() => typeCheck(dir, [dir]));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toMatch(
      /Reading .*tsconfig\.json failed with \d+ error\(s\)/
    );
    expect(stderr()).toMatch(/tsconfig\.json\(\d+,\d+\): error TS\d+/);
  });

  it("names the file a missing extends target pointed at", () => {
    const dir = pluginFixture({
      "package.json": PACKAGE_JSON,
      "tsconfig.json": MISSING_EXTENDS_TSCONFIG,
      [path.join("src", "main.ts")]: MAIN_TS,
    });
    const stderr = captureConsoleError();

    const error = thrown(() => typeCheck(dir, [dir]));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toMatch(/Reading .*tsconfig\.json failed/);
    expect(stderr()).toContain("does-not-exist.json");
  });

  it("names the path it looked for when there is no tsconfig.json", () => {
    const dir = pluginFixture({
      "package.json": PACKAGE_JSON,
      [path.join("src", "main.ts")]: MAIN_TS,
    });

    const error = thrown(() => typeCheck(dir, [dir]));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain(path.join(dir, "tsconfig.json"));
  });

  it("names the devDependency when typescript cannot be resolved", () => {
    const dir = pluginFixture(cleanFixtureFiles());
    const empty = tempDir("lore-typecheck-empty-");

    const error = thrown(() => typeCheck(dir, [empty]));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain("typescript is not installed");
    expect(error.message).toContain("--no-typecheck");
  });

  // TypeScript 7 resolves to a lib/version.cjs with no compiler API, so this
  // is the path an author who installs the current default takes. It has to
  // read as a CLI failure, not a TypeError from inside the first API call.
  it("refuses a typescript without the compiler API as a CliCommandError, not a TypeError", () => {
    const dir = pluginFixture(cleanFixtureFiles());
    const apiless = tempDir("lore-typecheck-apiless-");
    const fakeEntry = writeFakeTypeScript(apiless, "7.0.0");

    const error = thrown(() => typeCheck(dir, [apiless, dir]));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error).not.toBeInstanceOf(TypeError);
    expect(error.message).toContain("7.0.0");
    expect(error.message).toContain(fakeEntry);
    expect(error.message).toContain("TypeScript 5");
    expect(error.message).toContain("--no-typecheck");
    expect(error.message).toContain("getParsedCommandLineOfConfigFile");
  });

  it("reports unknown when the module has no version", () => {
    const dir = pluginFixture(cleanFixtureFiles());
    const apiless = tempDir("lore-typecheck-apiless-");
    writeFakeTypeScript(apiless);

    const error = thrown(() => typeCheck(dir, [apiless, dir]));

    expect(error).toBeInstanceOf(CliCommandError);
    expect(error.message).toContain("version unknown");
  });
});
