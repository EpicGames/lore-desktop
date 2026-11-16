// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import {
  createEventsNamespace,
  type EventsTransport,
  type PluginEventsExt,
} from "../eventsNamespace";

import type { BridgeCommon } from "../types";

function makeCommon(pluginId = "@test/events-ns"): BridgeCommon & {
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

function makeTransport(): EventsTransport & {
  subscribeMock: ReturnType<typeof vi.fn>;
} {
  const subscribeMock = vi.fn().mockReturnValue({ dispose: vi.fn() });
  return { subscribe: subscribeMock, subscribeMock };
}

function makeExt(): PluginEventsExt & {
  onMock: ReturnType<typeof vi.fn>;
  emitMock: ReturnType<typeof vi.fn>;
} {
  const onMock = vi.fn().mockReturnValue({ dispose: vi.fn() });
  const emitMock = vi.fn();
  return { on: onMock, emit: emitMock, onMock, emitMock };
}

describe("createEventsNamespace", () => {
  describe("emit — bare key (happy path)", () => {
    it("emits with exactly one plugin:<self>/ prefix", () => {
      const common = makeCommon("@test/emitter");
      const transport = makeTransport();
      const ext = makeExt();
      const events = createEventsNamespace(common, transport, ext);

      events.emit("myEvent", { data: 42 });

      expect(ext.emitMock).toHaveBeenCalledWith(
        "plugin:@test/emitter/myEvent",
        { data: 42 }
      );
    });

    it("emits with the correct prefix for a different plugin id", () => {
      const common = makeCommon("@acme/widget");
      const transport = makeTransport();
      const ext = makeExt();
      const events = createEventsNamespace(common, transport, ext);

      events.emit("stateChanged", null);

      expect(ext.emitMock).toHaveBeenCalledWith(
        "plugin:@acme/widget/stateChanged",
        null
      );
    });
  });

  describe("emit — pre-prefixed key rejection", () => {
    it('throws TypeError when key starts with "plugin:" (foreign prefix)', () => {
      const common = makeCommon("@test/emitter");
      const transport = makeTransport();
      const ext = makeExt();
      const events = createEventsNamespace(common, transport, ext);

      expect(() => events.emit("plugin:other/x", {})).toThrow(TypeError);
    });

    it("error message names events.emit and the offending key (foreign prefix)", () => {
      const common = makeCommon("@test/emitter");
      const transport = makeTransport();
      const ext = makeExt();
      const events = createEventsNamespace(common, transport, ext);

      expect(() => events.emit("plugin:other/x", {})).toThrowError(
        /events\.emit\(\).*"plugin:other\/x".*bare key/
      );
    });

    it("throws TypeError when key uses the plugin's OWN prefix", () => {
      const common = makeCommon("@test/emitter");
      const transport = makeTransport();
      const ext = makeExt();
      const events = createEventsNamespace(common, transport, ext);

      expect(() => events.emit("plugin:@test/emitter/myEvent", {})).toThrow(
        TypeError
      );
    });

    it("error message names events.emit and the offending key (own prefix)", () => {
      const common = makeCommon("@test/emitter");
      const transport = makeTransport();
      const ext = makeExt();
      const events = createEventsNamespace(common, transport, ext);

      expect(() =>
        events.emit("plugin:@test/emitter/myEvent", {})
      ).toThrowError(
        /events\.emit\(\).*"plugin:@test\/emitter\/myEvent".*bare key/
      );
    });

    it("does not call ext.emit when the key is rejected", () => {
      const common = makeCommon("@test/emitter");
      const transport = makeTransport();
      const ext = makeExt();
      const events = createEventsNamespace(common, transport, ext);

      try {
        events.emit("plugin:other/x", {});
      } catch {
        // expected
      }
      expect(ext.emitMock).not.toHaveBeenCalled();
    });
  });

  describe("emit — error precedence", () => {
    it("disposed error takes precedence over pre-prefixed key", () => {
      const common = makeCommon("@test/disposed");
      const transport = makeTransport();
      const ext = makeExt();
      const events = createEventsNamespace(common, transport, ext);

      common.dispose();

      expect(() => events.emit("plugin:other/x", {})).toThrowError(
        /bridge has been disposed/
      );
    });

    it("disposed error takes precedence over missing transport", () => {
      const common = makeCommon("@test/disposed");
      const transport = makeTransport();
      const events = createEventsNamespace(common, transport);

      common.dispose();

      expect(() => events.emit("validKey", {})).toThrowError(
        /bridge has been disposed/
      );
    });

    it("missing transport error takes precedence over pre-prefixed key", () => {
      const common = makeCommon("@test/no-ext");
      const transport = makeTransport();
      const events = createEventsNamespace(common, transport);

      expect(() => events.emit("plugin:other/x", {})).toThrowError(
        /transport is not attached/
      );
    });
  });

  describe("on — plugin-prefixed keys route through ext", () => {
    it("own-prefix key routes through ext.on", () => {
      const common = makeCommon("@test/listener");
      const transport = makeTransport();
      const ext = makeExt();
      const events = createEventsNamespace(common, transport, ext);

      const cb = vi.fn();
      events.on("plugin:@test/listener/myEvent" as never, cb);

      expect(ext.onMock).toHaveBeenCalledWith(
        "plugin:@test/listener/myEvent",
        cb
      );
      expect(transport.subscribeMock).not.toHaveBeenCalled();
    });

    it("foreign-prefix key routes through ext.on", () => {
      const common = makeCommon("@test/listener");
      const transport = makeTransport();
      const ext = makeExt();
      const events = createEventsNamespace(common, transport, ext);

      const cb = vi.fn();
      events.on("plugin:@other/plugin/someEvent" as never, cb);

      expect(ext.onMock).toHaveBeenCalledWith(
        "plugin:@other/plugin/someEvent",
        cb
      );
    });

    it("host event key routes through transport.subscribe", () => {
      const common = makeCommon("@test/listener");
      const transport = makeTransport();
      const ext = makeExt();
      const events = createEventsNamespace(common, transport, ext);

      const cb = vi.fn();
      events.on("file:opened" as never, cb);

      expect(transport.subscribeMock).toHaveBeenCalledWith("file:opened", cb);
      expect(ext.onMock).not.toHaveBeenCalled();
    });
  });

  describe("on — post-dispose", () => {
    it("throws with plugin id and operation name", () => {
      const common = makeCommon("@test/disposed-on");
      const transport = makeTransport();
      const events = createEventsNamespace(common, transport);

      common.dispose();

      expect(() => events.on("file:opened" as never, vi.fn())).toThrowError(
        "[@test/disposed-on] plugin bridge has been disposed; events.on after deactivate is not allowed"
      );
    });
  });
});
