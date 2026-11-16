// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { createDataNamespace } from "../dataNamespace";

import type { BridgeCommon } from "../types";
import type { PluginData } from "@lore-vcs/desktop-plugins-sdk";

function makeCommon(pluginId = "@test/data-ns"): BridgeCommon & {
  dispose(): void;
} {
  let disposed = false;
  return {
    pluginId,
    isDisposed: () => disposed,
    guardDisposed(operation) {
      if (disposed) {
        throw new Error(
          `[${pluginId}] plugin bridge has been disposed; ${operation} after deactivate is not allowed`
        );
      }
    },
    dispose() {
      disposed = true;
    },
  };
}

function makeTransport(): PluginData & {
  getMock: ReturnType<typeof vi.fn>;
  onMock: ReturnType<typeof vi.fn>;
} {
  const getMock = vi.fn().mockResolvedValue("value");
  const onMock = vi.fn().mockReturnValue({ dispose: vi.fn() });
  return {
    get: getMock,
    on: onMock,
    getMock,
    onMock,
  } as unknown as PluginData & {
    getMock: ReturnType<typeof vi.fn>;
    onMock: ReturnType<typeof vi.fn>;
  };
}

describe("createDataNamespace", () => {
  describe("pre-dispose (happy path)", () => {
    it("data.get delegates to the transport", async () => {
      const common = makeCommon();
      const transport = makeTransport();
      const data = createDataNamespace(common, transport);

      const result = await data.get("someKey" as never);
      expect(result).toBe("value");
      expect(transport.getMock).toHaveBeenCalledWith("someKey", undefined);
    });

    it("data.on delegates to the transport", () => {
      const common = makeCommon();
      const transport = makeTransport();
      const data = createDataNamespace(common, transport);

      const cb = vi.fn();
      const disposable = data.on("someKey" as never, cb);
      expect(disposable).toHaveProperty("dispose");
      expect(transport.onMock).toHaveBeenCalledWith("someKey", cb, undefined);
    });
  });

  describe("post-dispose", () => {
    it("data.on throws with plugin id and operation name", () => {
      const common = makeCommon("@test/disposed-on");
      const transport = makeTransport();
      const data = createDataNamespace(common, transport);

      common.dispose();

      expect(() => data.on("someKey" as never, vi.fn())).toThrowError(
        /\[@test\/disposed-on\].*data\.on/
      );
    });

    it("data.on throws with the standard disposed message", () => {
      const common = makeCommon("@test/disposed-on");
      const transport = makeTransport();
      const data = createDataNamespace(common, transport);

      common.dispose();

      expect(() => data.on("someKey" as never, vi.fn())).toThrowError(
        "[@test/disposed-on] plugin bridge has been disposed; data.on after deactivate is not allowed"
      );
    });

    it("data.get rejects (not throws) with plugin id and operation name", async () => {
      const common = makeCommon("@test/disposed-get");
      const transport = makeTransport();
      const data = createDataNamespace(common, transport);

      common.dispose();

      // Must reject, not throw synchronously.
      const promise = data.get("someKey" as never);
      await expect(promise).rejects.toThrowError(
        /\[@test\/disposed-get\].*data\.get/
      );
    });

    it("data.get rejection carries the standard disposed message", async () => {
      const common = makeCommon("@test/disposed-get");
      const transport = makeTransport();
      const data = createDataNamespace(common, transport);

      common.dispose();

      await expect(data.get("someKey" as never)).rejects.toThrowError(
        "[@test/disposed-get] plugin bridge has been disposed; data.get after deactivate is not allowed"
      );
    });

    it("data.get returns a rejected Promise (not a synchronous throw)", () => {
      const common = makeCommon("@test/sync-check");
      const transport = makeTransport();
      const data = createDataNamespace(common, transport);

      common.dispose();

      // Calling data.get must not throw synchronously — it must return a
      // rejected promise. This is the same discipline as commands.call.
      let threw = false;
      let result: unknown;
      try {
        result = data.get("someKey" as never);
      } catch {
        threw = true;
      }
      expect(threw).toBe(false);
      expect(result).toBeInstanceOf(Promise);
      // Suppress unhandled rejection.
      (result as Promise<unknown>).catch(() => {});
    });
  });

  describe("no transport (stub path)", () => {
    it("data.get rejects when no transport is supplied", async () => {
      const common = makeCommon("@test/no-transport");
      const data = createDataNamespace(common);

      await expect(data.get("someKey" as never)).rejects.toThrowError(
        /transport is not attached.*@test\/no-transport/
      );
    });

    it("data.on throws when no transport is supplied", () => {
      const common = makeCommon("@test/no-transport");
      const data = createDataNamespace(common);

      expect(() => data.on("someKey" as never, vi.fn())).toThrowError(
        /transport is not attached.*@test\/no-transport/
      );
    });

    it("disposed error takes precedence over missing transport for data.get", async () => {
      const common = makeCommon("@test/both");
      const data = createDataNamespace(common);

      common.dispose();

      // Should see "disposed", not "transport not attached".
      await expect(data.get("someKey" as never)).rejects.toThrowError(
        /bridge has been disposed/
      );
    });

    it("disposed error takes precedence over missing transport for data.on", () => {
      const common = makeCommon("@test/both");
      const data = createDataNamespace(common);

      common.dispose();

      expect(() => data.on("someKey" as never, vi.fn())).toThrowError(
        /bridge has been disposed/
      );
    });
  });
});
