// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { CliCommandError, CliUsageError, parseCliArgs, usage } from "../args";

describe("parseCliArgs", () => {
  it("defaults to create with no out-dir and no help", () => {
    expect(parseCliArgs([])).toEqual({
      command: "create",
      outDir: undefined,
      help: false,
    });
  });

  it("reads --out-dir as a separate argument", () => {
    expect(parseCliArgs(["--out-dir", "/plugins/root"])).toEqual({
      command: "create",
      outDir: "/plugins/root",
      help: false,
    });
  });

  it("reads --out-dir in = form", () => {
    expect(parseCliArgs(["--out-dir=/plugins/root"])).toEqual({
      command: "create",
      outDir: "/plugins/root",
      help: false,
    });
  });

  it("keeps a leading ~ unexpanded for resolveTarget to handle", () => {
    expect(parseCliArgs(["--out-dir", "~/plugins"])).toEqual({
      command: "create",
      outDir: "~/plugins",
      help: false,
    });
  });

  it("reads --help", () => {
    expect(parseCliArgs(["--help"])).toEqual({
      command: "create",
      outDir: undefined,
      help: true,
    });
  });

  it("reads --help alongside --out-dir", () => {
    expect(parseCliArgs(["--help", "--out-dir", "/x"])).toEqual({
      command: "create",
      outDir: "/x",
      help: true,
    });
  });

  it.each([
    { label: "an unknown flag", argv: ["--force"] },
    { label: "an unknown short flag", argv: ["-f"] },
    { label: "a stray positional", argv: ["my-plugin"] },
    { label: "a positional after a flag", argv: ["--out-dir", "/x", "y"] },
  ])("rejects $label", ({ argv }) => {
    expect(() => parseCliArgs(argv)).toThrow(CliUsageError);
  });

  // "" is a string, so it passes the type check and parseArgs alike, but
  // path.resolve(cwd, "") is cwd — the scaffold would land at ./@scope/name
  // instead of the ./name that omitting the flag produces.
  it.each([
    { label: "empty", argv: ["--out-dir", ""] },
    { label: "empty via =", argv: ["--out-dir="] },
    { label: "a single space", argv: ["--out-dir", " "] },
    { label: "whitespace only", argv: ["--out-dir", "  \t "] },
  ])("rejects an --out-dir that is $label", ({ argv }) => {
    expect(() => parseCliArgs(argv)).toThrow(CliUsageError);
    expect(() => parseCliArgs(argv)).toThrow(/--out-dir/);
  });

  // Only the emptiness test trims; the value itself is passed through verbatim.
  it("passes an --out-dir with surrounding whitespace through unchanged", () => {
    expect(parseCliArgs(["--out-dir", " /plugins "])).toEqual({
      command: "create",
      outDir: " /plugins ",
      help: false,
    });
  });

  it("reports the offending flag when rejecting an unknown one", () => {
    expect(() => parseCliArgs(["--force"])).toThrow(/force/);
  });

  // A leading - routes to create's own option parser, so the rejection is
  // parseArgs' unknown-option message, not an unknown-command one.
  it("treats a leading dash as a create option, not a command name", () => {
    expect(() => parseCliArgs(["-f"])).toThrow(/Unknown option '-f'/);
    expect(() => parseCliArgs(["-f"])).not.toThrow(/Unknown command/);
  });
});

describe("parseCliArgs create", () => {
  it("accepts the command named explicitly", () => {
    expect(parseCliArgs(["create"])).toEqual({
      command: "create",
      outDir: undefined,
      help: false,
    });
  });

  it("accepts --out-dir after the command", () => {
    expect(parseCliArgs(["create", "--out-dir", "/x"])).toEqual({
      command: "create",
      outDir: "/x",
      help: false,
    });
  });

  it("rejects a positional after the command", () => {
    expect(() => parseCliArgs(["create", "y"])).toThrow(CliUsageError);
  });
});

describe("parseCliArgs build", () => {
  it("defaults dir to the current directory with typecheck true", () => {
    expect(parseCliArgs(["build"])).toEqual({
      command: "build",
      dir: ".",
      help: false,
      typecheck: true,
    });
  });

  it("reads dir from the first positional", () => {
    expect(parseCliArgs(["build", "./plugin"])).toEqual({
      command: "build",
      dir: "./plugin",
      help: false,
      typecheck: true,
    });
  });

  it("keeps a leading ~ unexpanded for the command to handle", () => {
    expect(parseCliArgs(["build", "~/p"])).toEqual({
      command: "build",
      dir: "~/p",
      help: false,
      typecheck: true,
    });
  });

  it("reads --help", () => {
    expect(parseCliArgs(["build", "--help"])).toEqual({
      command: "build",
      dir: ".",
      help: true,
      typecheck: true,
    });
  });

  it("reads --no-typecheck", () => {
    expect(parseCliArgs(["build", "--no-typecheck"])).toEqual({
      command: "build",
      dir: ".",
      help: false,
      typecheck: false,
    });
  });

  it("reads --no-typecheck with dir before it", () => {
    expect(parseCliArgs(["build", "./x", "--no-typecheck"])).toEqual({
      command: "build",
      dir: "./x",
      help: false,
      typecheck: false,
    });
  });

  it("reads --no-typecheck with dir after it", () => {
    expect(parseCliArgs(["build", "--no-typecheck", "./x"])).toEqual({
      command: "build",
      dir: "./x",
      help: false,
      typecheck: false,
    });
  });

  it("rejects a second directory", () => {
    expect(() => parseCliArgs(["build", "a", "b"])).toThrow(CliUsageError);
  });

  it("rejects --out-dir, which belongs to create", () => {
    expect(() => parseCliArgs(["build", "--out-dir", "/x"])).toThrow(
      CliUsageError
    );
  });

  it("rejects --watch, which no command accepts", () => {
    expect(() => parseCliArgs(["build", "--watch"])).toThrow(CliUsageError);
    expect(() => parseCliArgs(["build", "--watch"])).toThrow(/Unknown option/);
  });
});

describe("parseCliArgs dev", () => {
  it("defaults dir to the current directory with typecheck true", () => {
    expect(parseCliArgs(["dev"])).toEqual({
      command: "dev",
      dir: ".",
      help: false,
      typecheck: true,
    });
  });

  it("reads dir from the first positional", () => {
    expect(parseCliArgs(["dev", "./plugin"])).toEqual({
      command: "dev",
      dir: "./plugin",
      help: false,
      typecheck: true,
    });
  });

  it("keeps a leading ~ unexpanded for the command to handle", () => {
    expect(parseCliArgs(["dev", "~/p"])).toEqual({
      command: "dev",
      dir: "~/p",
      help: false,
      typecheck: true,
    });
  });

  it("reads --help", () => {
    expect(parseCliArgs(["dev", "--help"])).toEqual({
      command: "dev",
      dir: ".",
      help: true,
      typecheck: true,
    });
  });

  it("reads --no-typecheck", () => {
    expect(parseCliArgs(["dev", "--no-typecheck"])).toEqual({
      command: "dev",
      dir: ".",
      help: false,
      typecheck: false,
    });
  });

  it("reads --no-typecheck with dir before it", () => {
    expect(parseCliArgs(["dev", "./x", "--no-typecheck"])).toEqual({
      command: "dev",
      dir: "./x",
      help: false,
      typecheck: false,
    });
  });

  it("reads --no-typecheck with dir after it", () => {
    expect(parseCliArgs(["dev", "--no-typecheck", "./x"])).toEqual({
      command: "dev",
      dir: "./x",
      help: false,
      typecheck: false,
    });
  });

  it("rejects a second directory", () => {
    expect(() => parseCliArgs(["dev", "a", "b"])).toThrow(CliUsageError);
  });

  it("rejects --out-dir, which belongs to create", () => {
    expect(() => parseCliArgs(["dev", "--out-dir", "/x"])).toThrow(
      CliUsageError
    );
  });

  it("rejects --watch, which no command accepts", () => {
    expect(() => parseCliArgs(["dev", "--watch"])).toThrow(CliUsageError);
    expect(() => parseCliArgs(["dev", "--watch"])).toThrow(/Unknown option/);
  });
});

describe("parseCliArgs pack", () => {
  it("defaults dir to the current directory without typecheck", () => {
    expect(parseCliArgs(["pack"])).toEqual({
      command: "pack",
      dir: ".",
      help: false,
    });
    expect(parseCliArgs(["pack"])).not.toHaveProperty("typecheck");
  });

  it("reads dir from the first positional", () => {
    expect(parseCliArgs(["pack", "./plugin"])).toEqual({
      command: "pack",
      dir: "./plugin",
      help: false,
    });
  });

  it("keeps a leading ~ unexpanded for the command to handle", () => {
    expect(parseCliArgs(["pack", "~/p"])).toEqual({
      command: "pack",
      dir: "~/p",
      help: false,
    });
  });

  it("reads --help", () => {
    expect(parseCliArgs(["pack", "--help"])).toEqual({
      command: "pack",
      dir: ".",
      help: true,
    });
  });

  it("rejects --no-typecheck, which only build accepts", () => {
    expect(() => parseCliArgs(["pack", "--no-typecheck"])).toThrow(
      CliUsageError
    );
    expect(() => parseCliArgs(["pack", "--no-typecheck"])).toThrow(
      /Unknown option/
    );
  });

  it("rejects a second directory", () => {
    expect(() => parseCliArgs(["pack", "a", "b"])).toThrow(CliUsageError);
  });

  it("rejects --out-dir, which belongs to create", () => {
    expect(() => parseCliArgs(["pack", "--out-dir", "/x"])).toThrow(
      CliUsageError
    );
  });

  it("rejects --watch, which no command accepts", () => {
    expect(() => parseCliArgs(["pack", "--watch"])).toThrow(CliUsageError);
    expect(() => parseCliArgs(["pack", "--watch"])).toThrow(/Unknown option/);
  });
});

describe("parseCliArgs unknown command", () => {
  it("names the offending word and the commands that exist", () => {
    expect(() => parseCliArgs(["frobnicate"])).toThrow(CliUsageError);
    expect(() => parseCliArgs(["frobnicate"])).toThrow(/frobnicate/);
    expect(() => parseCliArgs(["frobnicate"])).toThrow(
      /create, build, dev, pack/
    );
  });

  // A bare word is a command, so the pre-subcommand "stray positional" case is
  // now reported as a command nobody implements.
  it("reports a bare plugin name as an unknown command", () => {
    expect(() => parseCliArgs(["my-plugin"])).toThrow(/my-plugin/);
  });
});

describe("CliUsageError", () => {
  it("is discriminable by name so the shell can map it to an exit code", () => {
    expect(new CliUsageError("x").name).toBe("CliUsageError");
  });
});

describe("CliCommandError", () => {
  it("is discriminable by name so the shell can map it to an exit code", () => {
    expect(new CliCommandError("x").name).toBe("CliCommandError");
  });
});

describe("usage", () => {
  it("documents both options and the default layout", () => {
    const text = usage();

    expect(text).toContain("--out-dir <path>");
    expect(text).toContain("--help");
    expect(text).toContain("--no-typecheck");
    expect(text).toContain("<path>/@<scope>/<name>");
    expect(text).toContain("./<name>");
  });

  it("names a concrete --out-dir example", () => {
    expect(usage()).toMatch(/lore-plugin --out-dir \S+/);
  });

  it("documents the build and pack commands", () => {
    const text = usage();

    expect(text).toContain("lore-plugin build");
    expect(text).toContain("lore-plugin dev");
    expect(text).toContain("lore-plugin pack");
    expect(text).toContain("[dir]");
  });

  it("shows --no-typecheck in the build usage line", () => {
    expect(usage()).toContain("build [dir] [--no-typecheck]");
  });

  it("shows --no-typecheck in the dev usage line", () => {
    expect(usage()).toContain("dev [dir] [--no-typecheck]");
  });

  it("offers no --watch flag", () => {
    expect(usage()).not.toContain("--watch");
  });
});
