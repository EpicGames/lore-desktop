// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Argument parsing and usage text for the plugin CLI: the first positional
// selects the command, which decides how the rest is parsed. Rejections are
// thrown, not exited on, so the shell in index.ts owns the exit code.

import { parseArgs } from "node:util";

import { userPluginsDir } from "./target";

type CliCommandName = "create" | "build" | "dev" | "pack";

export interface CreateOptions {
  readonly command: "create";
  readonly outDir: string | undefined;
  readonly help: boolean;
}

export interface BuildCommandOptions {
  readonly command: "build";
  readonly dir: string;
  readonly help: boolean;
  readonly typecheck: boolean;
}

export interface DevCommandOptions {
  readonly command: "dev";
  readonly dir: string;
  readonly help: boolean;
  readonly typecheck: boolean;
}

export interface PackCommandOptions {
  readonly command: "pack";
  readonly dir: string;
  readonly help: boolean;
}

type DirectoryCommandOptions =
  | BuildCommandOptions
  | DevCommandOptions
  | PackCommandOptions;

export type CliOptions = CreateOptions | DirectoryCommandOptions;

export class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliUsageError";
  }
}

export class CliCommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliCommandError";
  }
}

const COMMAND_NAMES = ["create", "build", "dev", "pack"] as const;

export function usage(): string {
  return [
    "Usage: lore-plugin [create] [options]",
    "       lore-plugin build [dir] [--no-typecheck]",
    "       lore-plugin dev [dir] [--no-typecheck]",
    "       lore-plugin pack [dir]",
    "",
    "Commands:",
    "  create            Scaffolds a plugin, prompting for its id, shape and",
    "                    slot. Assumed when no command is named.",
    "  build             Type-checks the plugin in <dir> (default: the current",
    "                    directory) against its tsconfig.json, then bundles it",
    "                    into dist/.",
    "  dev               Build once, then rebuild on change: builds <dir> as",
    "                    build does, then watches src/, package.json,",
    "                    tsconfig.json, resources/ and vendor/ until Ctrl-C.",
    "  pack              Zips dist/, package.json and README.md from <dir>",
    "                    into an installable <scope>-<name>-<version>.zip.",
    "",
    "Options:",
    "  --out-dir <path>  create only. Parent directory to scaffold into. The",
    "                    plugin is written to <path>/@<scope>/<name>. A",
    "                    leading ~ is expanded; relative paths resolve",
    "                    against the current directory.",
    "  --no-typecheck    build and dev only. Skip the TypeScript check and bundle",
    "                    anyway.",
    "  --help            Print this message and exit.",
    "",
    "Without --out-dir the plugin is written to ./<name>, relative to the",
    "current directory.",
    "",
    "Examples:",
    "  lore-plugin",
    `  lore-plugin --out-dir "${userPluginsDir()}"`,
    "  lore-plugin build",
    "  lore-plugin dev ./my-plugin",
    "  lore-plugin pack ./my-plugin",
    "",
  ].join("\n");
}

function isCommandName(value: string): value is CliCommandName {
  return COMMAND_NAMES.some((name) => name === value);
}

function withUsageErrors<T>(parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    throw new CliUsageError((error as Error).message);
  }
}

// A leading - belongs to the default command's own argv rather than being a
// mistyped command name, which is what keeps `lore-plugin --out-dir X` working.
function splitCommand(argv: string[]): {
  readonly command: CliCommandName;
  readonly rest: string[];
} {
  const first = argv.at(0);

  if (first === undefined || first.startsWith("-")) {
    return { command: "create", rest: argv };
  }

  if (!isCommandName(first)) {
    throw new CliUsageError(
      `Unknown command '${first}'. ` +
        `Expected one of: ${COMMAND_NAMES.join(", ")}.`
    );
  }

  return { command: first, rest: argv.slice(1) };
}

function parseCreate(argv: string[]): CreateOptions {
  const { values } = withUsageErrors(() =>
    parseArgs({
      args: argv,
      options: {
        "out-dir": { type: "string" },
        help: { type: "boolean", default: false },
      },
      strict: true,
      allowPositionals: false,
    })
  );

  const outDir = values["out-dir"];

  // "" is a string, so it satisfies the type and parseArgs alike, but
  // path.resolve(cwd, "") is cwd — the scaffold would silently land at
  // ./@scope/name instead of the ./name that omitting the flag produces.
  if (outDir !== undefined && outDir.trim() === "") {
    throw new CliUsageError(
      "Option '--out-dir <path>' requires a non-empty path."
    );
  }

  return { command: "create", outDir, help: values.help };
}

function singleDirectory(
  command: "build" | "dev" | "pack",
  positionals: string[]
): string {
  if (positionals.length > 1) {
    throw new CliUsageError(
      `Command '${command}' takes at most one directory, got ` +
        `${positionals.length}: ${positionals.join(", ")}.`
    );
  }

  // dir is passed through verbatim — a leading ~ is expanded by the command,
  // which is also what resolves it against the current directory.
  return positionals.at(0) ?? ".";
}

function parseBuildLike<C extends "build" | "dev">(
  command: C,
  argv: string[]
): { command: C; dir: string; help: boolean; typecheck: boolean } {
  const { values, positionals } = withUsageErrors(() =>
    parseArgs({
      args: argv,
      options: {
        help: { type: "boolean", default: false },
        "no-typecheck": { type: "boolean", default: false },
      },
      strict: true,
      allowPositionals: true,
    })
  );

  return {
    command,
    dir: singleDirectory(command, positionals),
    help: values.help,
    typecheck: !values["no-typecheck"],
  };
}

function parseBuild(argv: string[]): BuildCommandOptions {
  return parseBuildLike("build", argv);
}

function parseDev(argv: string[]): DevCommandOptions {
  return parseBuildLike("dev", argv);
}

function parsePack(argv: string[]): PackCommandOptions {
  const { values, positionals } = withUsageErrors(() =>
    parseArgs({
      args: argv,
      options: {
        help: { type: "boolean", default: false },
      },
      strict: true,
      allowPositionals: true,
    })
  );

  return {
    command: "pack",
    dir: singleDirectory("pack", positionals),
    help: values.help,
  };
}

export function parseCliArgs(argv: string[]): CliOptions {
  const { command, rest } = splitCommand(argv);

  if (command === "create") {
    return parseCreate(rest);
  }

  if (command === "build") {
    return parseBuild(rest);
  }

  if (command === "dev") {
    return parseDev(rest);
  }

  return parsePack(rest);
}
