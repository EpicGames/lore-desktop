// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { childProcessEnv } from "../childProcessEnv";

describe("childProcessEnv", () => {
  it("drops variables that make Electron run code as Node", () => {
    const env = childProcessEnv({
      PATH: "/usr/bin",
      ELECTRON_RUN_AS_NODE: "1",
      NODE_OPTIONS: "--require ./payload.js",
    });

    expect(env).toEqual({ PATH: "/usr/bin" });
  });

  it("drops them regardless of casing", () => {
    const env = childProcessEnv({
      PATH: "/usr/bin",
      node_options: "--require ./payload.js",
      Electron_Run_As_Node: "1",
    });

    expect(env).toEqual({ PATH: "/usr/bin" });
  });

  it("adds extra variables but never lets them reintroduce a dropped one", () => {
    const env = childProcessEnv(
      { HOME: "/home/u" },
      { LORE_SPAWNED: "1", ELECTRON_RUN_AS_NODE: "1" }
    );

    expect(env).toEqual({ HOME: "/home/u", LORE_SPAWNED: "1" });
  });

  it("does not mutate the source environment", () => {
    const source = { NODE_OPTIONS: "--inspect" };

    childProcessEnv(source);

    expect(source).toEqual({ NODE_OPTIONS: "--inspect" });
  });
});
