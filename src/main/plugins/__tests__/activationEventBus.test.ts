// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { createActivationEventBus } from "../activationEventBus";

describe("activationEventBus", () => {
  it("fires emitted events on all subscribers", () => {
    const bus = createActivationEventBus();
    const a = vi.fn();
    const b = vi.fn();
    bus.on("app:launched", a);
    bus.on("app:launched", b);

    bus.emit("app:launched");
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("lets subscribers unsubscribe via the returned function", () => {
    const bus = createActivationEventBus();
    const handler = vi.fn();
    const off = bus.on("app:launched", handler);

    off();
    bus.emit("app:launched");
    expect(handler).not.toHaveBeenCalled();
  });

  it("does not fire unrelated events", () => {
    const bus = createActivationEventBus();
    const handler = vi.fn();
    bus.on("app:launched", handler);

    bus.emit("app:repositoryOpened");
    expect(handler).not.toHaveBeenCalled();
  });

  it("waitFor resolves once on the next emit", async () => {
    const bus = createActivationEventBus();
    const promise = bus.waitFor("app:launched");
    bus.emit("app:launched");
    await expect(promise).resolves.toBeUndefined();
  });

  it("dispose removes all listeners", () => {
    const bus = createActivationEventBus();
    const handler = vi.fn();
    bus.on("app:launched", handler);
    bus.dispose();
    bus.emit("app:launched");
    expect(handler).not.toHaveBeenCalled();
  });
});
