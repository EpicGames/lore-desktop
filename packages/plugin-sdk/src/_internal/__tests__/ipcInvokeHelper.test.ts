// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import {
  createIpcInvokeHelper,
  type IpcInvokeBackend,
} from "../ipcInvokeHelper";

function makeBackend(): {
  backend: IpcInvokeBackend;
  resolveNext(value: unknown): void;
  rejectNext(err: unknown): void;
  invokeCalls: { channel: string; envelope: unknown }[];
} {
  const invokeCalls: { channel: string; envelope: unknown }[] = [];
  const pending: {
    resolve: (v: unknown) => void;
    reject: (e: unknown) => void;
  }[] = [];
  const backend: IpcInvokeBackend = {
    invoke(channel, envelope) {
      invokeCalls.push({ channel, envelope });
      return new Promise<unknown>((resolve, reject) => {
        pending.push({ resolve, reject });
      });
    },
  };
  return {
    backend,
    resolveNext(value) {
      const next = pending.shift();
      if (!next) throw new Error("no pending invoke to resolve");
      next.resolve(value);
    },
    rejectNext(err) {
      const next = pending.shift();
      if (!next) throw new Error("no pending invoke to reject");
      next.reject(err);
    },
    invokeCalls,
  };
}

describe("createIpcInvokeHelper", () => {
  it("resolves with the value returned by the backend", async () => {
    const { backend, resolveNext } = makeBackend();
    const helper = createIpcInvokeHelper({
      ipc: backend,
      pluginId: "@urc/test",
    });
    const p = helper.invoke<string>("ch", { foo: 1 });
    resolveNext("ok");
    await expect(p).resolves.toBe("ok");
  });

  it("rejects with a pluginId-tagged Error preserving the underlying cause", async () => {
    const { backend, rejectNext } = makeBackend();
    const helper = createIpcInvokeHelper({
      ipc: backend,
      pluginId: "@urc/test",
    });
    const underlying = new Error("boom");
    const p = helper.invoke("ch", null, { description: "commands.execute" });
    rejectNext(underlying);
    await expect(p).rejects.toThrow(/^\[@urc\/test\] commands\.execute: boom$/);
    await expect(p).rejects.toMatchObject({ cause: underlying });
  });

  it("falls back to the channel name when description is omitted", async () => {
    const { backend, rejectNext } = makeBackend();
    const helper = createIpcInvokeHelper({
      ipc: backend,
      pluginId: "@urc/test",
    });
    const p = helper.invoke("plugin:command:execute", null);
    rejectNext(new Error("nope"));
    await expect(p).rejects.toThrow(
      /^\[@urc\/test\] plugin:command:execute: nope$/
    );
  });

  it("swallows rejection and resolves undefined under fireAndForget, logging warn", async () => {
    const { backend, rejectNext } = makeBackend();
    const warn = vi.fn();
    const helper = createIpcInvokeHelper({
      ipc: backend,
      pluginId: "@urc/test",
      logger: { warn },
    });
    const p = helper.invoke("ch", null, {
      fireAndForget: true,
      description: "log",
    });
    rejectNext(new Error("kaboom"));
    await expect(p).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/^\[@urc\/test\] log: kaboom$/);
  });

  it("rejects pending invokes with 'bridge disposed' on dispose", async () => {
    const { backend } = makeBackend();
    const helper = createIpcInvokeHelper({
      ipc: backend,
      pluginId: "@urc/test",
    });
    const p = helper.invoke("ch", null, { description: "commands.execute" });
    helper.dispose();
    await expect(p).rejects.toThrow(
      /^\[@urc\/test\] commands\.execute: bridge disposed$/
    );
    // Dispose-source errors carry no `cause` because the underlying is a
    // plain string sentinel, not a wrapped Error.
    const dispErr = await p.catch((e: unknown) => e as Error);
    expect(dispErr.cause).toBeUndefined();
  });

  // A main-side envelope-shape rejection arrives as an ordinary backend
  // error; this pins that path to the same wrapping (pluginId-tagged message +
  // Error.cause) as any other rejection.
  it("wraps a main-side shape-rejection error with pluginId tag + cause (source c)", async () => {
    const { backend, rejectNext } = makeBackend();
    const helper = createIpcInvokeHelper({
      ipc: backend,
      pluginId: "@urc/test",
    });
    const shapeErr = new Error("envelope shape invalid: missing pluginId");
    const p = helper.invoke("ch", null, { description: "commands.execute" });
    rejectNext(shapeErr);
    await expect(p).rejects.toThrow(
      /^\[@urc\/test\] commands\.execute: envelope shape invalid: missing pluginId$/
    );
    await expect(p).rejects.toMatchObject({ cause: shapeErr });
  });

  it("dispose is idempotent — subsequent calls are no-ops", () => {
    const { backend } = makeBackend();
    const helper = createIpcInvokeHelper({
      ipc: backend,
      pluginId: "@urc/test",
    });
    helper.dispose();
    expect(() => helper.dispose()).not.toThrow();
    expect(helper.pendingCount()).toBe(0);
  });

  it("rejects new invokes after dispose with 'bridge disposed' (request/reply)", async () => {
    const { backend, invokeCalls } = makeBackend();
    const helper = createIpcInvokeHelper({
      ipc: backend,
      pluginId: "@urc/test",
    });
    helper.dispose();
    const p = helper.invoke("ch", null, { description: "commands.execute" });
    await expect(p).rejects.toThrow(
      /^\[@urc\/test\] commands\.execute: bridge disposed$/
    );
    // Backend MUST NOT be called once disposed.
    expect(invokeCalls).toHaveLength(0);
  });

  it("after dispose, fireAndForget invokes log+resolve undefined without hitting the backend", async () => {
    const { backend, invokeCalls } = makeBackend();
    const warn = vi.fn();
    const helper = createIpcInvokeHelper({
      ipc: backend,
      pluginId: "@urc/test",
      logger: { warn },
    });
    helper.dispose();
    const p = helper.invoke("ch", null, {
      fireAndForget: true,
      description: "log",
    });
    await expect(p).resolves.toBeUndefined();
    expect(invokeCalls).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/^\[@urc\/test\] log: bridge disposed$/)
    );
  });

  it("pendingCount reflects the number of in-flight invokes", async () => {
    const { backend, resolveNext } = makeBackend();
    const helper = createIpcInvokeHelper({
      ipc: backend,
      pluginId: "@urc/test",
    });
    expect(helper.pendingCount()).toBe(0);
    const p1 = helper.invoke("ch", null);
    const p2 = helper.invoke("ch", null);
    expect(helper.pendingCount()).toBe(2);
    resolveNext("a");
    await p1;
    expect(helper.pendingCount()).toBe(1);
    resolveNext("b");
    await p2;
    expect(helper.pendingCount()).toBe(0);
  });

  // Confirms the helper composes against the IpcInvokeBackend interface
  // with zero Electron-specific assumptions — any backend supplying
  // `invoke(channel, envelope): Promise<unknown>` works.
  it("works against any backend satisfying IpcInvokeBackend (forward-compat seam)", async () => {
    let captured: { channel: string; envelope: unknown } | null = null;
    const customBackend: IpcInvokeBackend = {
      invoke(channel, envelope) {
        captured = { channel, envelope };
        return Promise.resolve({ ok: true });
      },
    };
    const helper = createIpcInvokeHelper({
      ipc: customBackend,
      pluginId: "@urc/test",
    });
    const result = await helper.invoke<{ ok: boolean }>("mock:ch", {
      payload: 42,
    });
    expect(captured).toEqual({
      channel: "mock:ch",
      envelope: { payload: 42 },
    });
    expect(result).toEqual({ ok: true });
  });

  // Defense against accidentally calling reject on a slot that dispose
  // already cleaned up. A late reply (resolving or rejecting) after
  // dispose must be a silent drop — never a UnhandledPromiseRejection.
  it("late wire-level reply after dispose is silently dropped", async () => {
    const { backend, resolveNext } = makeBackend();
    const helper = createIpcInvokeHelper({
      ipc: backend,
      pluginId: "@urc/test",
    });
    const p = helper.invoke("ch", null, { description: "commands.execute" });
    // Attach a rejection handler now so it doesn't show up as
    // unhandled when dispose rejects this slot.
    const rejection = p.catch((e: unknown) => e);
    helper.dispose();
    // Now the late wire reply arrives. Should not throw, should not
    // log, should not flip the already-settled outer promise.
    resolveNext("late value");
    const err = await rejection;
    expect((err as Error).message).toMatch(
      /^\[@urc\/test\] commands\.execute: bridge disposed$/
    );
  });
});
