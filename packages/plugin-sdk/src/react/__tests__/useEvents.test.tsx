// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { act, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PluginBridgeContext } from "../_internal";
import { useEvents } from "../useEvents";

import type { PluginBridge } from "../../bridge";
import type { EventPayload, EventType } from "../../types";

type EventHandler = (payloads: unknown[]) => void;

// Minimal bridge shim tracking subscribe/dispose calls.
function makeBridge() {
  const listeners: Record<string, EventHandler[]> = {};
  let subscribeCount = 0;
  let disposeCount = 0;

  const bridge: PluginBridge = {
    pluginId: "@urc/test",
    log: vi.fn(),
    commands: {
      register: vi.fn(() => ({ dispose: vi.fn() })),
      execute: vi.fn(async () => undefined),
    },
    events: {
      on(eventType, handler) {
        subscribeCount++;
        const list = listeners[eventType] ?? (listeners[eventType] = []);
        list.push(handler);
        return {
          dispose() {
            disposeCount++;
            const idx = list.indexOf(handler);
            if (idx >= 0) list.splice(idx, 1);
          },
        };
      },
    },
    contributions: {
      statusBar: {
        add: vi.fn(() => ({ dispose: vi.fn() })),
        update: vi.fn(),
        remove: vi.fn(),
      },
    },
    dispose: vi.fn(),
  };

  return {
    bridge,
    fire(eventType: string, payloads: unknown[]) {
      for (const h of listeners[eventType] ?? []) h(payloads);
    },
    get subscribeCount() {
      return subscribeCount;
    },
    get disposeCount() {
      return disposeCount;
    },
  };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("useEvents", () => {
  it("subscribes exactly once per mount even as caller state changes", async () => {
    const mock = makeBridge();
    const handlerSpy = vi.fn();

    // Re-renders on every payload with a fresh inline handler; asserts the
    // subscription stays at 1 across state updates.
    function Probe() {
      const [count, setCount] = useState(0);
      useEvents("file:opened", (payloads) => {
        handlerSpy(payloads);
        setCount((c) => c + payloads.length);
      });
      return <div data-testid="probe">{count}</div>;
    }

    const { getByTestId } = render(
      <PluginBridgeContext.Provider value={mock.bridge}>
        <Probe />
      </PluginBridgeContext.Provider>
    );

    expect(mock.subscribeCount).toBe(1);

    await act(async () => {
      mock.fire("file:opened", [{ path: "/a.txt", name: "a.txt" }]);
    });
    await act(async () => {
      mock.fire("file:opened", [{ path: "/b.txt", name: "b.txt" }]);
    });
    await act(async () => {
      mock.fire("file:opened", [{ path: "/c.txt", name: "c.txt" }]);
    });

    expect(handlerSpy).toHaveBeenCalledTimes(3);
    expect(getByTestId("probe").textContent).toBe("3");
    // Subscription did not churn across re-renders.
    expect(mock.subscribeCount).toBe(1);
    expect(mock.disposeCount).toBe(0);
  });

  it("always invokes the LATEST handler closure on event fire", async () => {
    const mock = makeBridge();
    const calls: string[] = [];

    // A new closure over `tag` each render; the subscription must dispatch
    // into the latest one, so an emit after re-render sees tag="b".
    function Probe() {
      const [tag, setTag] = useState("a");
      useEvents("file:opened", () => {
        calls.push(tag);
      });
      return (
        <button
          data-testid="switch"
          onClick={() => {
            setTag("b");
          }}
        />
      );
    }

    const { getByTestId } = render(
      <PluginBridgeContext.Provider value={mock.bridge}>
        <Probe />
      </PluginBridgeContext.Provider>
    );

    await act(async () => {
      mock.fire("file:opened", [
        { path: "/x", name: "x" } satisfies EventPayload["file:opened"],
      ]);
    });
    expect(calls).toEqual(["a"]);

    await act(async () => {
      getByTestId("switch").click();
    });
    await act(async () => {
      mock.fire("file:opened", [{ path: "/y", name: "y" }]);
    });

    expect(calls).toEqual(["a", "b"]);
    expect(mock.subscribeCount).toBe(1);
  });

  it("disposes the subscription exactly once on unmount", () => {
    const mock = makeBridge();

    function Probe() {
      useEvents("file:opened", () => {});
      return null;
    }

    const { unmount } = render(
      <PluginBridgeContext.Provider value={mock.bridge}>
        <Probe />
      </PluginBridgeContext.Provider>
    );

    expect(mock.subscribeCount).toBe(1);
    expect(mock.disposeCount).toBe(0);

    unmount();

    expect(mock.disposeCount).toBe(1);
  });

  it("returns a Disposable; calling dispose() mid-effect stops further deliveries", () => {
    const mock = makeBridge();
    const handlerSpy = vi.fn();
    let captured: { dispose(): void } | null = null;

    function Probe() {
      const d = useEvents("file:opened", (payloads) => handlerSpy(payloads));
      captured = d;
      return null;
    }

    render(
      <PluginBridgeContext.Provider value={mock.bridge}>
        <Probe />
      </PluginBridgeContext.Provider>
    );

    expect(mock.subscribeCount).toBe(1);

    act(() => {
      mock.fire("file:opened", [{ path: "/first" }]);
    });
    expect(handlerSpy).toHaveBeenCalledTimes(1);

    // Dispose mid-effect; subsequent emits must not reach the handler.
    expect(captured).not.toBeNull();
    act(() => captured!.dispose());
    expect(mock.disposeCount).toBe(1);

    act(() => {
      mock.fire("file:opened", [{ path: "/second" }]);
    });
    expect(handlerSpy).toHaveBeenCalledTimes(1);
  });

  it("dispose() is idempotent and does not double-dispose on unmount", () => {
    const mock = makeBridge();
    let captured: { dispose(): void } | null = null;

    function Probe() {
      captured = useEvents("file:opened", () => {});
      return null;
    }

    const { unmount } = render(
      <PluginBridgeContext.Provider value={mock.bridge}>
        <Probe />
      </PluginBridgeContext.Provider>
    );

    expect(mock.subscribeCount).toBe(1);

    act(() => captured!.dispose());
    expect(mock.disposeCount).toBe(1);

    act(() => captured!.dispose());
    expect(mock.disposeCount).toBe(1);

    // Unmount must not re-dispose the already-gone subscription.
    unmount();
    expect(mock.disposeCount).toBe(1);
  });

  it("re-subscribes when the event type changes", async () => {
    const mock = makeBridge();

    function Probe({ eventType }: { eventType: EventType }) {
      useEvents(eventType, () => {});
      return null;
    }

    const { rerender } = render(
      <PluginBridgeContext.Provider value={mock.bridge}>
        <Probe eventType="file:opened" />
      </PluginBridgeContext.Provider>
    );

    expect(mock.subscribeCount).toBe(1);
    expect(mock.disposeCount).toBe(0);

    rerender(
      <PluginBridgeContext.Provider value={mock.bridge}>
        <Probe eventType="repository:opened" />
      </PluginBridgeContext.Provider>
    );

    // Type change re-subscribes: dispose the old, open a new one.
    expect(mock.subscribeCount).toBe(2);
    expect(mock.disposeCount).toBe(1);
  });
});
