// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Tests for findRendererCommand prototype-safety. The lookup must only
// resolve own-property command keys — prototype methods like "constructor",
// "toString", and "hasOwnProperty" must never leak through.

import { describe, expect, it, vi } from "vitest";

import type { RendererDomainInput } from "../domains/defineRendererDomain";
import type { CommandInvocationContext } from "@lore-vcs/desktop-plugins-sdk";

let lastCtx: CommandInvocationContext | undefined;

// Stub rendererDomains with a plain-object commands map so prototype
// properties are reachable via bracket access but NOT own keys.
const fakeDomain: RendererDomainInput = {
  commands: {
    "test.hello": (_host: unknown, _args: unknown) => "hello",
    "test.recordCtx": (
      _host: unknown,
      _args: unknown,
      ctx: CommandInvocationContext
    ) => {
      lastCtx = ctx;
      return "ok";
    },
  },
};

vi.mock("../domains/index", () => ({
  rendererDomains: [fakeDomain],
}));

const { findRendererCommand, runRendererCommand } =
  await import("../domains/runRendererCommand");

describe("findRendererCommand", () => {
  describe("prototype-safety", () => {
    it("returns undefined for 'constructor'", () => {
      expect(findRendererCommand("constructor")).toBeUndefined();
    });

    it("returns undefined for 'toString'", () => {
      expect(findRendererCommand("toString")).toBeUndefined();
    });

    it("returns undefined for 'hasOwnProperty'", () => {
      expect(findRendererCommand("hasOwnProperty")).toBeUndefined();
    });

    it("returns undefined for '$'-prefixed domain metadata keys", () => {
      expect(findRendererCommand("$capability")).toBeUndefined();
    });
  });

  describe("legitimate command resolution", () => {
    it("resolves a registered command by key", () => {
      const result = findRendererCommand("test.hello");
      expect(result).toBeTypeOf("function");
    });

    it("returns undefined for an unregistered key", () => {
      expect(findRendererCommand("test.nonexistent")).toBeUndefined();
    });
  });
});

describe("runRendererCommand", () => {
  // The caller id is how orgPluginLifecycleMiddleware (and any future
  // caller-scoped cleanup) knows which plugin to react to — see
  // domains/org.ts.
  it("passes the calling plugin's id as ctx.caller", async () => {
    lastCtx = undefined;
    const store = {
      dispatch: vi.fn(),
      getState: vi.fn(),
    } as unknown as Parameters<typeof runRendererCommand>[0]["store"];

    await new Promise<void>((resolve) => {
      runRendererCommand(
        { store, pluginId: "@acme/org-plugin" },
        "test.recordCtx",
        undefined,
        { complete: resolve }
      );
    });

    expect(lastCtx?.caller).toBe("@acme/org-plugin");
  });
});
