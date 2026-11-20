// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { TOKEN_ENV_VAR as MAIN_TOKEN_ENV_VAR } from "../../src/main/runtimeToken";
import { splitDevLauncherEnv, TOKEN_ENV_VAR } from "../lib/devLauncherEnv.mjs";

describe("splitDevLauncherEnv", () => {
  it("uses the variable Electron main reads", () => {
    expect(TOKEN_ENV_VAR).toBe(MAIN_TOKEN_ENV_VAR);
  });

  it("removes the token from the launcher env and gives it only to electron-vite", () => {
    const env: NodeJS.ProcessEnv = { [TOKEN_ENV_VAR]: "secret", PATH: "/bin" };

    const { pluginBuildEnv, electronViteEnv } = splitDevLauncherEnv(env);

    expect(env).toEqual({ PATH: "/bin" });
    expect(pluginBuildEnv).toEqual({ PATH: "/bin" });
    expect(electronViteEnv).toEqual({
      [TOKEN_ENV_VAR]: "secret",
      PATH: "/bin",
    });
  });

  it("returns copies, so later launcher env changes reach neither child", () => {
    const env: NodeJS.ProcessEnv = { [TOKEN_ENV_VAR]: "secret" };

    const { pluginBuildEnv, electronViteEnv } = splitDevLauncherEnv(env);
    env.LATER = "1";

    expect(pluginBuildEnv).not.toHaveProperty("LATER");
    expect(electronViteEnv).not.toHaveProperty("LATER");
  });

  it.each([
    ["unset", {}],
    ["empty", { [TOKEN_ENV_VAR]: "" }],
  ])("passes no token to either child when it is %s", (_label, initial) => {
    const env: NodeJS.ProcessEnv = { ...initial, PATH: "/bin" };

    const { pluginBuildEnv, electronViteEnv } = splitDevLauncherEnv(env);

    expect(env).not.toHaveProperty(TOKEN_ENV_VAR);
    expect(pluginBuildEnv).not.toHaveProperty(TOKEN_ENV_VAR);
    expect(electronViteEnv).not.toHaveProperty(TOKEN_ENV_VAR);
  });
});
