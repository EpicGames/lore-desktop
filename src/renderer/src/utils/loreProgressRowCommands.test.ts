// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// The link from a Lore command to the toast row that already shows it. A
// command registered too late, or released too early, gets a second row.

import { afterEach, describe, expect, it } from "vitest";

import {
  isProgressRowCommand,
  releaseProgressRowCommand,
  runProgressRowCommand,
} from "./loreProgressRowCommands";

const liveSignal = () => new AbortController().signal;

const deferred = () => {
  let resolve!: () => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe("loreProgressRowCommands", () => {
  afterEach(() => {
    releaseProgressRowCommand("cmd-1");
  });

  it("registers a row-owning command before its invoke starts", async () => {
    let registeredAtInvoke = false;

    await runProgressRowCommand(
      { commandId: "cmd-1", ownsRow: true, signal: liveSignal() },
      async () => {
        registeredAtInvoke = isProgressRowCommand("cmd-1");
      }
    );

    expect(registeredAtInvoke).toBe(true);
  });

  it("releases the command when its invoke settles", async () => {
    await runProgressRowCommand(
      { commandId: "cmd-1", ownsRow: true, signal: liveSignal() },
      async () => {}
    );

    expect(isProgressRowCommand("cmd-1")).toBe(false);
  });

  it("releases the command when its invoke throws, and passes the error on", async () => {
    const invoke = deferred();
    const run = runProgressRowCommand(
      { commandId: "cmd-1", ownsRow: true, signal: liveSignal() },
      () => invoke.promise
    );
    expect(isProgressRowCommand("cmd-1")).toBe(true);

    invoke.reject(new Error("Lore command failed"));

    await expect(run).rejects.toThrow("Lore command failed");
    expect(isProgressRowCommand("cmd-1")).toBe(false);
  });

  it("keeps a cancelled command registered until main reports its end", async () => {
    const controller = new AbortController();
    const invoke = deferred();
    const run = runProgressRowCommand(
      { commandId: "cmd-1", ownsRow: true, signal: controller.signal },
      () => invoke.promise
    );

    controller.abort();
    invoke.reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
    await expect(run).rejects.toThrow("Aborted");

    expect(isProgressRowCommand("cmd-1")).toBe(true);
    releaseProgressRowCommand("cmd-1");
    expect(isProgressRowCommand("cmd-1")).toBe(false);
  });

  it("does not register a command whose request has no row", async () => {
    let registeredAtInvoke = true;

    await runProgressRowCommand(
      { commandId: "cmd-1", ownsRow: false, signal: liveSignal() },
      async () => {
        registeredAtInvoke = isProgressRowCommand("cmd-1");
      }
    );

    expect(registeredAtInvoke).toBe(false);
  });

  it("does not register a command already cancelled, whose invoke never starts", async () => {
    const controller = new AbortController();
    controller.abort();

    await runProgressRowCommand(
      { commandId: "cmd-1", ownsRow: true, signal: controller.signal },
      async () => {}
    );

    expect(isProgressRowCommand("cmd-1")).toBe(false);
  });

  it("is not fooled by commandIds named after Object.prototype members", () => {
    expect(isProgressRowCommand("toString")).toBe(false);
    expect(isProgressRowCommand("__proto__")).toBe(false);
  });
});
