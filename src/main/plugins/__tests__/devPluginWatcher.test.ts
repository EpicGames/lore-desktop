// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, mkdirSync, mkdtempSync, rmSync } from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDevPluginWatcher } from "../dev/devPluginWatcher";

import type { DevPluginWatcherOptions } from "../dev/devPluginWatcher";
import type { WatchListener, WatchOptions } from "fs";

vi.mock("electron-log", () => {
  const fns = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { default: fns, ...fns };
});

type FakeWatcher = {
  path: string;
  options: WatchOptions;
  fire: WatchListener<string>;
  close: ReturnType<typeof vi.fn>;
  emitError: (err: Error) => void;
};

let dir: string;
let watchers: FakeWatcher[];
let onChange: ReturnType<typeof vi.fn>;

const fakeWatch = ((
  watchPath: string,
  options: WatchOptions,
  listener: WatchListener<string>
) => {
  // Mirror fs.watch: a missing directory throws synchronously.
  if (!existsSync(watchPath)) throw new Error(`ENOENT: ${watchPath}`);

  const errorListeners: ((err: Error) => void)[] = [];
  const watcher: FakeWatcher & {
    on: (event: string, handler: (err: Error) => void) => void;
  } = {
    path: watchPath,
    options,
    fire: listener,
    close: vi.fn(),
    emitError: (err: Error) => errorListeners.forEach((l) => l(err)),
    on: (event, handler) => {
      if (event === "error") errorListeners.push(handler);
    },
  };
  watchers.push(watcher);
  return watcher;
}) as unknown as NonNullable<DevPluginWatcherOptions["watch"]>;

const create = (debounceMs?: number) =>
  createDevPluginWatcher({
    pluginId: "acme.demo",
    dir,
    onChange,
    debounceMs,
    watch: fakeWatch,
  });

const dirWatcher = () => watchers[0];
const distPath = () => path.join(dir, "dist");

beforeEach(() => {
  vi.useFakeTimers();
  dir = mkdtempSync(path.join(os.tmpdir(), "lore-desktop-dev-watcher-"));
  watchers = [];
  onChange = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

describe("createDevPluginWatcher", () => {
  it("watches the plugin dir non-recursively and dist recursively", () => {
    mkdirSync(distPath());

    create();

    expect(watchers).toHaveLength(2);
    expect(watchers[0].path).toBe(dir);
    expect(watchers[0].options.recursive).toBe(false);
    expect(watchers[1].path).toBe(distPath());
    expect(watchers[1].options.recursive).toBe(true);
  });

  it("arms the dist watcher only once dist appears", () => {
    create();
    expect(watchers).toHaveLength(1);

    mkdirSync(distPath());
    dirWatcher().fire("rename", "dist");

    expect(watchers).toHaveLength(2);
    expect(watchers[1].path).toBe(distPath());
    expect(watchers[1].options.recursive).toBe(true);
  });

  it("leaves dist unarmed when the dir event arrives before the dir exists", () => {
    create();

    dirWatcher().fire("rename", "dist");

    expect(watchers).toHaveLength(1);
  });

  it("throws when the plugin dir itself cannot be watched, leaving no handle behind", () => {
    // A dev row whose folder is gone. Unlike a missing dist/ this is the
    // caller's to handle, so the throw propagates instead of being swallowed.
    rmSync(dir, { recursive: true, force: true });

    expect(() => create()).toThrow(/ENOENT/);
    expect(watchers).toEqual([]);
  });

  it("coalesces rapid dist events into one onChange per quiet period", () => {
    mkdirSync(distPath());
    create();
    const dist = watchers[1];

    dist.fire("change", "dist/index.js");
    vi.advanceTimersByTime(100);
    dist.fire("change", "dist/index.js");
    vi.advanceTimersByTime(100);
    dist.fire("change", "dist/style.css");

    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(onChange).toHaveBeenCalledTimes(1);

    dist.fire("change", "dist/index.js");
    vi.advanceTimersByTime(400);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("reacts to package.json but ignores unrelated entries", () => {
    create();

    dirWatcher().fire("change", "package.json");
    vi.advanceTimersByTime(400);
    expect(onChange).toHaveBeenCalledTimes(1);

    dirWatcher().fire("change", "src");
    dirWatcher().fire("change", null);
    vi.advanceTimersByTime(400);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("closes both watchers, drops the pending flush, and ignores later events", () => {
    mkdirSync(distPath());
    const handle = create();
    const dist = watchers[1];

    dist.fire("change", "dist/index.js");
    handle.close();

    expect(dirWatcher().close).toHaveBeenCalledTimes(1);
    expect(dist.close).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(400);
    expect(onChange).not.toHaveBeenCalled();

    dist.fire("change", "dist/index.js");
    dirWatcher().fire("change", "package.json");
    vi.advanceTimersByTime(400);
    expect(onChange).not.toHaveBeenCalled();

    handle.close();
    expect(dirWatcher().close).toHaveBeenCalledTimes(1);
  });

  it("re-arms the dist watcher after it errors out", () => {
    mkdirSync(distPath());
    create();
    const dist = watchers[1];

    dist.emitError(new Error("EMFILE"));
    expect(dist.close).toHaveBeenCalledTimes(1);

    dirWatcher().fire("rename", "dist");

    expect(watchers).toHaveLength(3);
    expect(watchers[2].path).toBe(distPath());
    // The errored watcher was already dropped, so it is not closed twice.
    expect(dist.close).toHaveBeenCalledTimes(1);
  });
});
