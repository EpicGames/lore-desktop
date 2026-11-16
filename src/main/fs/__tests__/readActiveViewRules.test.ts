// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { execFileSync } from "child_process";
import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "fs";
import os from "os";
import path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as ResolveInsideDirectoryModule from "../../utils/resolveInsideDirectory";
import type * as FsModule from "fs";
import type * as FsPromisesModule from "fs/promises";

// Let a test act in the window between the containment check and the open,
// and right after the open, while the real implementations still run.
const hooks = vi.hoisted(() => ({
  afterResolve: undefined as (() => void) | undefined,
  afterOpen: undefined as (() => void) | undefined,
}));

vi.mock("../../utils/resolveInsideDirectory", async (importOriginal) => {
  const actual = await importOriginal<typeof ResolveInsideDirectoryModule>();
  return {
    ...actual,
    resolveInsideDirectory: async (
      ...args: Parameters<typeof actual.resolveInsideDirectory>
    ) => {
      const resolved = await actual.resolveInsideDirectory(...args);
      hooks.afterResolve?.();
      return resolved;
    },
  };
});

vi.mock("fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromisesModule>();
  return {
    ...actual,
    open: async (...args: Parameters<typeof actual.open>) => {
      const handle = await actual.open(...args);
      hooks.afterOpen?.();
      return handle;
    },
  };
});

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

const { createActiveViewRulesHandler, readActiveViewRules } =
  await import("../readActiveViewRules");
const { clearRealpathRootCache } =
  await import("../../utils/resolveInsideDirectory");
const { default: log } = await import("electron-log");

let workDir: string;
let repo: string;

function writeView(content: string, folder = ".lore") {
  mkdirSync(path.join(repo, folder), { recursive: true });
  writeFileSync(path.join(repo, folder, "view"), content);
}

beforeEach(() => {
  workDir = mkdtempSync(path.join(os.tmpdir(), "lore-desktop-active-view-"));
  repo = path.join(workDir, "repo");
  mkdirSync(repo);
  clearRealpathRootCache();
  hooks.afterResolve = undefined;
  hooks.afterOpen = undefined;
});

afterEach(() => {
  rmSync(workDir, { recursive: true, force: true });
});

// A refusal must never read as "no view file": that would show the whole
// repository as in view.
const ABSENT = { status: "absent" };
const UNREADABLE = { status: "unreadable" };

describe("readActiveViewRules", () => {
  it("reports absent when the repository has no view file", async () => {
    mkdirSync(path.join(repo, ".lore"));

    await expect(readActiveViewRules(repo)).resolves.toEqual(ABSENT);
  });

  it("reports absent when there is no metadata folder at all", async () => {
    await expect(readActiveViewRules(repo)).resolves.toEqual(ABSENT);
  });

  it("returns the file's non-empty lines as rules", async () => {
    writeView("**\n!/Code\n!/Docs\n");

    await expect(readActiveViewRules(repo)).resolves.toEqual({
      status: "read",
      rules: ["**", "!/Code", "!/Docs"],
    });
  });

  it("reads the legacy .urc folder when there is no .lore", async () => {
    writeView("/Audio\n", ".urc");

    await expect(readActiveViewRules(repo)).resolves.toEqual({
      status: "read",
      rules: ["/Audio"],
    });
  });

  it("prefers .lore over .urc, without falling back when .lore has no view", async () => {
    mkdirSync(path.join(repo, ".lore"));
    writeView("/Audio\n", ".urc");

    await expect(readActiveViewRules(repo)).resolves.toEqual(ABSENT);
  });

  it("reports unreadable for a file over the byte-size cap", async () => {
    writeView("x".repeat(1_000_001));

    await expect(readActiveViewRules(repo)).resolves.toEqual(UNREADABLE);
  });

  it("reports unreadable for a rule count over the cap", async () => {
    writeView(Array.from({ length: 2001 }, (_, i) => `/dir${i}`).join("\n"));

    await expect(readActiveViewRules(repo)).resolves.toEqual(UNREADABLE);
  });

  it("reports unreadable for a view file symlinked outside the repository", async () => {
    const outside = path.join(workDir, "secret.txt");
    writeFileSync(outside, "do-not-read\n");
    mkdirSync(path.join(repo, ".lore"));
    symlinkSync(outside, path.join(repo, ".lore", "view"));

    await expect(readActiveViewRules(repo)).resolves.toEqual(UNREADABLE);
  });

  it("reports unreadable for a metadata folder symlinked outside the repository", async () => {
    const outsideDir = path.join(workDir, "elsewhere");
    mkdirSync(outsideDir);
    writeFileSync(path.join(outsideDir, "view"), "do-not-read\n");
    symlinkSync(outsideDir, path.join(repo, ".lore"));

    await expect(readActiveViewRules(repo)).resolves.toEqual(UNREADABLE);
  });

  // The link exists, so the file isn't absent; its target just isn't there.
  it.skipIf(process.platform === "win32")(
    "reports unreadable, not absent, for a dangling symlink at the view path",
    async () => {
      mkdirSync(path.join(repo, ".lore"));
      symlinkSync(
        path.join(repo, "missing.view"),
        path.join(repo, ".lore", "view")
      );

      await expect(readActiveViewRules(repo)).resolves.toEqual(UNREADABLE);
    }
  );

  it("reports unreadable when the metadata path is not a folder", async () => {
    writeFileSync(path.join(repo, ".lore"), "not a folder\n");

    await expect(readActiveViewRules(repo)).resolves.toEqual(UNREADABLE);
  });

  it("reports unreadable when the view path is a directory", async () => {
    mkdirSync(path.join(repo, ".lore", "view"), { recursive: true });

    await expect(readActiveViewRules(repo)).resolves.toEqual(UNREADABLE);
  });

  // A link at the view path is refused even when its target is inside the
  // repository.
  it.skipIf(process.platform === "win32")(
    "refuses a view file symlinked to a file inside the repository",
    async () => {
      writeFileSync(path.join(repo, "inside.view"), "/Audio\n");
      mkdirSync(path.join(repo, ".lore"));
      symlinkSync(
        path.join(repo, "inside.view"),
        path.join(repo, ".lore", "view")
      );

      await expect(readActiveViewRules(repo)).resolves.toEqual(UNREADABLE);
    }
  );

  // Windows has no O_NOFOLLOW, so open follows the link and the post-open
  // checks pass for a target inside the repository; the refusal can't rely
  // on the open flags.
  describe("on a platform without O_NOFOLLOW", () => {
    afterEach(() => {
      vi.doUnmock("fs");
      vi.resetModules();
    });

    it.skipIf(process.platform === "win32")(
      "still refuses a view file symlinked to a file inside the repository",
      async () => {
        vi.resetModules();
        vi.doMock("fs", async (importOriginal) => {
          const actual = await importOriginal<typeof FsModule>();
          const constants = { ...actual.constants, O_NOFOLLOW: undefined };
          return { ...actual, constants, default: { ...actual, constants } };
        });
        const withoutNoFollow = await import("../readActiveViewRules");

        writeFileSync(path.join(repo, "inside.view"), "/Audio\n");
        mkdirSync(path.join(repo, ".lore"));
        symlinkSync(
          path.join(repo, "inside.view"),
          path.join(repo, ".lore", "view")
        );

        await expect(
          withoutNoFollow.readActiveViewRules(repo)
        ).resolves.toEqual(UNREADABLE);
      }
    );
  });

  // Opening a FIFO for reading blocks until a writer appears; a hang here
  // fails on the short timeout rather than stalling the suite.
  it.skipIf(process.platform === "win32")(
    "reports unreadable for a FIFO at the view path without blocking",
    { timeout: 2000 },
    async (ctx) => {
      mkdirSync(path.join(repo, ".lore"));
      try {
        execFileSync("mkfifo", [path.join(repo, ".lore", "view")]);
      } catch {
        ctx.skip();
      }

      await expect(readActiveViewRules(repo)).resolves.toEqual(UNREADABLE);
    }
  );

  describe("metadata folder swapped between the containment check and the open", () => {
    let outsideDir: string;
    const lore = () => path.join(repo, ".lore");
    const parked = () => path.join(repo, ".lore-parked");

    beforeEach(() => {
      vi.mocked(log.warn).mockClear();
      writeView("/Audio\n");
      outsideDir = path.join(workDir, "outside");
      mkdirSync(outsideDir);
      writeFileSync(path.join(outsideDir, "view"), "/OUTSIDE-SECRET\n");
      hooks.afterResolve = () => {
        renameSync(lore(), parked());
        symlinkSync(outsideDir, lore());
      };
    });

    it.skipIf(process.platform === "win32")(
      "refuses the outside file when the swap is left in place",
      async () => {
        await expect(readActiveViewRules(repo)).resolves.toEqual(UNREADABLE);
        expect(log.warn).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            reason: "resolves outside the repository after opening",
          })
        );
      }
    );

    it.skipIf(process.platform === "win32")(
      "refuses the outside file when the swap is undone right after the open",
      async () => {
        hooks.afterOpen = () => {
          unlinkSync(lore());
          renameSync(parked(), lore());
        };

        await expect(readActiveViewRules(repo)).resolves.toEqual(UNREADABLE);
        expect(log.warn).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({
            reason: "the opened file is not the one at the checked path",
          })
        );
      }
    );
  });
});

describe("createActiveViewRulesHandler", () => {
  it("reads the repository it was created for, ignoring anything the renderer passes", async () => {
    writeView("/Audio\n");
    const other = path.join(workDir, "other");
    mkdirSync(path.join(other, ".lore"), { recursive: true });
    writeFileSync(path.join(other, ".lore", "view"), "/Art\n");

    const handler = createActiveViewRulesHandler(repo) as (
      ...args: unknown[]
    ) => ReturnType<ReturnType<typeof createActiveViewRulesHandler>>;

    await expect(handler({}, other, "../other/.lore/view")).resolves.toEqual({
      repositoryPath: repo,
      status: "read",
      rules: ["/Audio"],
    });
  });

  it("passes an unreadable file's status through rather than reporting it absent", async () => {
    writeView("x".repeat(1_000_001));

    await expect(createActiveViewRulesHandler(repo)()).resolves.toEqual({
      repositoryPath: repo,
      status: "unreadable",
    });
  });
});
