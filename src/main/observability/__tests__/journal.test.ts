// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createJournal, journalFileNameFor, pruneJournals } from "../journal";

let dir: string;
let appendCalls: number;

// Real fs with appendFileSync counted, so batching is observable.
function countingFs() {
  return {
    appendFileSync: ((...args: Parameters<typeof fs.appendFileSync>) => {
      appendCalls++;
      return fs.appendFileSync(...args);
    }) as typeof fs.appendFileSync,
    statSync: fs.statSync,
    renameSync: fs.renameSync,
    rmSync: fs.rmSync,
    existsSync: fs.existsSync,
    mkdirSync: fs.mkdirSync,
  };
}

function readLines(file = "diagnostics.jsonl"): unknown[] {
  return fs
    .readFileSync(join(dir, file), "utf8")
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l));
}

beforeEach(() => {
  dir = fs.mkdtempSync(join(tmpdir(), "journal-"));
  appendCalls = 0;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("journal", () => {
  it("batches appends into one write after the interval", () => {
    const journal = createJournal({ dir, fs: countingFs() });
    journal.append({ n: 1 });
    journal.append({ n: 2 });
    journal.append({ n: 3 });

    vi.advanceTimersByTime(999);
    expect(appendCalls).toBe(0);
    expect(fs.existsSync(join(dir, "diagnostics.jsonl"))).toBe(false);

    vi.advanceTimersByTime(1);
    expect(appendCalls).toBe(1);
    expect(readLines()).toEqual([{ n: 1 }, { n: 2 }, { n: 3 }]);
  });

  it("writes JSON Lines that each parse", () => {
    const journal = createJournal({ dir });
    journal.append({ kind: "a", nested: { x: [1, 2] } });
    journal.append({ kind: "b", text: 'quote " and\nnewline' });
    vi.advanceTimersByTime(1000);

    const raw = fs.readFileSync(join(dir, "diagnostics.jsonl"), "utf8");
    expect(raw.endsWith("\n")).toBe(true);
    const lines = raw.trimEnd().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => JSON.parse(l))).toEqual([
      { kind: "a", nested: { x: [1, 2] } },
      { kind: "b", text: 'quote " and\nnewline' },
    ]);
  });

  it("drops the oldest on overflow and records a journalDrop line", () => {
    const journal = createJournal({ dir, now: () => 0 });
    for (let i = 0; i < 1005; i++) journal.append({ i });
    journal.flushSync();

    const lines = readLines() as Record<string, unknown>[];
    expect(lines[0]).toEqual({
      kind: "journalDrop",
      schemaVersion: 1,
      timestamp: "1970-01-01T00:00:00.000Z",
      dropped: 5,
    });
    const kept = lines.slice(1);
    expect(kept).toHaveLength(1000);
    expect(kept[0]).toEqual({ i: 5 });
    expect(kept[999]).toEqual({ i: 1004 });
    expect(journal.droppedCount()).toBe(5);

    journal.append({ i: "next" });
    journal.flushSync();
    // The counter resets per flush, so no second drop line appears.
    expect(readLines().slice(1001)).toEqual([{ i: "next" }]);
    expect(journal.droppedCount()).toBe(5);
  });

  it("counts entries that fail to serialise as dropped", () => {
    const journal = createJournal({ dir });
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    journal.append(circular);
    journal.append({ big: BigInt(1) });
    journal.append({ ok: true });
    journal.flushSync();

    const lines = readLines() as Record<string, unknown>[];
    expect(lines[0]).toMatchObject({ kind: "journalDrop", dropped: 2 });
    expect(lines.slice(1)).toEqual([{ ok: true }]);
    expect(journal.droppedCount()).toBe(2);
  });

  it("rotates at maxBytes and keeps at most one .old file", () => {
    const journal = createJournal({ dir, maxBytes: 2048 });
    const payload = "x".repeat(200);
    for (let i = 0; i < 60; i++) {
      journal.append({ i, payload });
      journal.flushSync();
    }

    expect(fs.readdirSync(dir).sort()).toEqual([
      "diagnostics.jsonl",
      "diagnostics.old.jsonl",
    ]);
    expect(
      fs.statSync(join(dir, "diagnostics.jsonl")).size
    ).toBeLessThanOrEqual(2048);
    expect(
      fs.statSync(join(dir, "diagnostics.old.jsonl")).size
    ).toBeLessThanOrEqual(2048);
    const last = readLines() as { i: number }[];
    expect(last[last.length - 1].i).toBe(59);
  });

  it("flushSync writes without advancing timers", () => {
    const journal = createJournal({ dir });
    journal.append({ n: 1 });
    journal.flushSync();
    expect(readLines()).toEqual([{ n: 1 }]);

    // The pending timer was cleared, so it writes nothing more.
    vi.advanceTimersByTime(5000);
    expect(readLines()).toEqual([{ n: 1 }]);
  });

  it("routes fs errors to onError without throwing", () => {
    const failure = new Error("disk full");
    const onError = vi.fn();
    const journal = createJournal({
      dir,
      onError,
      fs: {
        ...countingFs(),
        appendFileSync: () => {
          throw failure;
        },
      },
    });

    journal.append({ n: 1 });
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
    journal.append({ n: 2 });
    expect(() => journal.flushSync()).not.toThrow();
    expect(onError).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledWith(failure);
  });

  it("does not throw when onError itself throws", () => {
    const journal = createJournal({
      dir,
      onError: () => {
        throw new Error("handler broke");
      },
      fs: {
        ...countingFs(),
        mkdirSync: () => {
          throw new Error("no access");
        },
      },
    });
    journal.append({ n: 1 });
    expect(() => journal.flushSync()).not.toThrow();
  });

  it("close flushes and ignores later appends", () => {
    const journal = createJournal({ dir });
    journal.append({ n: 1 });
    journal.close();
    expect(readLines()).toEqual([{ n: 1 }]);

    journal.append({ n: 2 });
    vi.advanceTimersByTime(5000);
    journal.flushSync();
    expect(readLines()).toEqual([{ n: 1 }]);
  });

  it("creates the directory lazily", () => {
    const nested = join(dir, "a", "b");
    const journal = createJournal({ dir: nested });
    expect(fs.existsSync(nested)).toBe(false);
    journal.append({ n: 1 });
    journal.flushSync();
    expect(fs.existsSync(join(nested, "diagnostics.jsonl"))).toBe(true);
  });

  it.each(["../x", "a/b", "a\\b", "..", ""])(
    "rejects invalid fileName %j",
    (fileName) => {
      expect(() => createJournal({ dir, fileName })).toThrow(TypeError);
    }
  );
});

describe("journalFileNameFor", () => {
  it("names the journal after the process id", () => {
    expect(journalFileNameFor(4242)).toBe("diagnostics-4242.jsonl");
  });
});

describe("pruneJournals", () => {
  const CURRENT = "diagnostics-100.jsonl";
  const CURRENT_OLD = "diagnostics-100.old.jsonl";

  // Whole-second mtimes, so ordering holds on coarse filesystems.
  function touch(name: string, ageSeconds: number): void {
    const file = join(dir, name);
    fs.writeFileSync(file, "{}\n");
    const at = new Date(Date.UTC(2026, 0, 1) - ageSeconds * 1000);
    fs.utimesSync(file, at, at);
  }

  const files = () => fs.readdirSync(dir).sort();

  it("keeps the current file and its old file, however old", () => {
    touch(CURRENT, 10_000);
    touch(CURRENT_OLD, 10_001);
    for (let pid = 1; pid <= 6; pid++) touch(`diagnostics-${pid}.jsonl`, pid);

    pruneJournals(dir, CURRENT);

    expect(files()).toContain(CURRENT);
    expect(files()).toContain(CURRENT_OLD);
  });

  it("keeps the five newest other instances and deletes the rest", () => {
    touch(CURRENT, 0);
    for (let pid = 1; pid <= 8; pid++) {
      touch(`diagnostics-${pid}.jsonl`, pid * 10);
      touch(`diagnostics-${pid}.old.jsonl`, pid * 10 + 5);
    }

    pruneJournals(dir, CURRENT);

    const kept = [1, 2, 3, 4, 5].flatMap((pid) => [
      `diagnostics-${pid}.jsonl`,
      `diagnostics-${pid}.old.jsonl`,
    ]);
    expect(files()).toEqual([CURRENT, ...kept].sort());
  });

  it("honours a custom keep count", () => {
    for (let pid = 1; pid <= 3; pid++) touch(`diagnostics-${pid}.jsonl`, pid);

    pruneJournals(dir, CURRENT, 1);

    expect(files()).toEqual(["diagnostics-1.jsonl"]);
  });

  it("never touches files that are not instance journals", () => {
    const others = [
      "diagnostics.jsonl",
      "diagnostics.old.jsonl",
      "diagnostics-abc.jsonl",
      "diagnostics-1.jsonl.bak",
      "main.log",
    ];
    for (const name of others) touch(name, 100_000);
    for (let pid = 1; pid <= 7; pid++) touch(`diagnostics-${pid}.jsonl`, pid);

    pruneJournals(dir, CURRENT);

    for (const name of others) expect(files()).toContain(name);
    expect(files()).not.toContain("diagnostics-6.jsonl");
    expect(files()).not.toContain("diagnostics-7.jsonl");
  });

  it("does not throw when the directory is missing", () => {
    expect(() => pruneJournals(join(dir, "missing"), CURRENT)).not.toThrow();
  });

  it("leaves a file it cannot stat and survives remove errors", () => {
    const rmSync = vi.fn(() => {
      throw new Error("EBUSY");
    });
    const failing = {
      readdirSync: (() => [
        "diagnostics-1.jsonl",
        "diagnostics-2.jsonl",
      ]) as unknown as typeof fs.readdirSync,
      statSync: ((path: string) => {
        if (path.endsWith("diagnostics-1.jsonl")) throw new Error("EACCES");
        return { mtimeMs: 1 };
      }) as unknown as typeof fs.statSync,
      rmSync: rmSync as unknown as typeof fs.rmSync,
    };

    expect(() => pruneJournals(dir, CURRENT, 0, failing)).not.toThrow();
    expect(rmSync).toHaveBeenCalledExactlyOnceWith(
      join(dir, "diagnostics-2.jsonl"),
      { force: true }
    );
  });

  it("does not throw when listing fails", () => {
    const failing = {
      readdirSync: (() => {
        throw new Error("EIO");
      }) as unknown as typeof fs.readdirSync,
      statSync: fs.statSync,
      rmSync: fs.rmSync,
    };

    expect(() => pruneJournals(dir, CURRENT, 5, failing)).not.toThrow();
  });
});
