#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Executable entry for the `lore-plugin` binary: parses argv, then dispatches
// to the command in ./commands. The commands throw; this shell is the only
// place that renders a failure and chooses an exit code.

import { CliCommandError, CliUsageError, parseCliArgs, usage } from "./args";
import { runBuild } from "./commands/build";
import { runCreate } from "./commands/create";
import { runDev } from "./commands/dev";
import { runPack } from "./commands/pack";

function fail(message: string): never {
  console.error(`\n❌  ${message}\n`);
  process.exit(1);
}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2));

  if (options.help) {
    console.log(usage());
    return;
  }

  switch (options.command) {
    case "create":
      return runCreate(options);
    case "build":
      return runBuild(options);
    case "dev": {
      const session = await runDev(options);

      // Installing our own SIGINT handler replaces Node's default exit, so the
      // exit has to be explicit; 0 because Ctrl-C is the documented way to end
      // a watch session, not a failure.
      process.once("SIGINT", () => {
        session.close();
        process.exit(0);
      });
      return;
    }
    case "pack":
      return runPack(options);
  }
}

main().catch((error: unknown) => {
  // Matching on the name rather than instanceof avoids importing
  // @inquirer/core, which is a transitive dependency and not a declared one.
  if (error instanceof Error && error.name === "ExitPromptError") {
    console.error("\nCancelled.\n");
    process.exit(130);
  }

  if (error instanceof CliUsageError) {
    console.error(usage());
    fail(error.message);
  }

  if (error instanceof CliCommandError) {
    fail(error.message);
  }

  console.error(error);
  process.exit(1);
});
