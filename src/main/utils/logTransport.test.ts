// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { existsSync, mkdtempSync, renameSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import RealFile from "electron-log/src/node/transports/file/File.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { computeInstanceId, configureMainLog } from "./logTransport";

const MAX = 1024 ** 2;

// Minimal stand-in for electron-log's file transport backed by the library's
// real File, so the rotation override runs against genuine on-disk behavior.
// configureMainLog wraps logger.transports.file, so one fakeLogger == one app
// instance; two pointed at the same path reproduce concurrent instances.
function fakeLogger(filePath: string) {
  const file = new RealFile({
    path: filePath,
    writeOptions: { flag: "a", mode: 0o666, encoding: "utf8" },
    writeAsync: false,
  });
  // Mirror electron-log's transport: rotate (real File.size + archive) then
  // write. configureMainLog wraps this and reset()s the cached size first.
  const transport = Object.assign(
    (message: { data: unknown[] }) => {
      if (file.size > MAX) {
        transport.archiveLogFn(file);
        file.reset();
      }
      file.writeLine(String(message.data[0]));
    },
    {
      maxSize: MAX,
      format: "",
      getFile: () => file,
      archiveLogFn: (f: { toString(): string }) => {
        renameSync(f.toString(), join(dir, "main.old.log"));
      },
    }
  );
  return {
    variables: {} as Record<string, string>,
    transports: { file: transport },
  };
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "logtransport-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("computeInstanceId", () => {
  it("is the pid", () => {
    expect(computeInstanceId()).toBe(String(process.pid));
  });
});

describe("configureMainLog", () => {
  it("sets the instance id variable and an {instanceId} format", () => {
    const logger = fakeLogger(join(dir, "main.log"));
    const id = configureMainLog(logger as never);

    expect(id).toBe(String(process.pid));
    expect(logger.variables.instanceId).toBe(id);
    expect(logger.transports.file.format).toContain("[{instanceId}]");
  });

  it("rotates by real disk size when two instances share a file", () => {
    const p = join(dir, "main.log");
    const old = join(dir, "main.old.log");

    const a = fakeLogger(p);
    const b = fakeLogger(p);
    configureMainLog(a as never);
    configureMainLog(b as never);

    const line = (who: string, n: number) => ({
      data: [`[${who}] ${n} ${"y".repeat(200)}`],
    });
    // Combined > 1MB; each instance alone stays under (the bug's condition).
    for (let i = 0; i < 2900; i++) {
      a.transports.file(line("A", i));
      b.transports.file(line("B", i));
    }

    expect(statSync(p).size).toBeLessThanOrEqual(MAX);
    expect(existsSync(old)).toBe(true);
    // ~5800 synchronous disk writes; the 5s default times out under
    // full-suite I/O contention on Windows. Give it room.
  }, 20_000);
});
