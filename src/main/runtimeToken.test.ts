// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { takeTokenFromEnvironment, TOKEN_ENV_VAR } from "./runtimeToken";

describe("takeTokenFromEnvironment", () => {
  it("returns the key and removes it, so child processes do not inherit it", () => {
    const env: NodeJS.ProcessEnv = { [TOKEN_ENV_VAR]: "api-key", OTHER: "x" };

    expect(takeTokenFromEnvironment(env)).toBe("api-key");
    expect(env).toEqual({ OTHER: "x" });
  });

  it.each([
    ["unset", {}],
    ["empty", { [TOKEN_ENV_VAR]: "" }],
  ])("returns undefined when %s", (_label, env: NodeJS.ProcessEnv) => {
    expect(takeTokenFromEnvironment(env)).toBeUndefined();
    expect(TOKEN_ENV_VAR in env).toBe(false);
  });

  it("is read once: a second read finds nothing", () => {
    const env: NodeJS.ProcessEnv = { [TOKEN_ENV_VAR]: "api-key" };

    takeTokenFromEnvironment(env);

    expect(takeTokenFromEnvironment(env)).toBeUndefined();
  });
});
