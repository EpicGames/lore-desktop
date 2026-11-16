// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import {
  createArchiveBranchHandler,
  createRevisionSyncHandler,
} from "../mutations";

import type { Branch } from "@lore-vcs/desktop-plugins-sdk";

const B = (over: Partial<Branch>): Branch =>
  ({
    id: "b1",
    name: "b1",
    location: "local",
    latest: "rev-1",
    isCurrent: false,
    ...over,
  }) as unknown as Branch;

const tick = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

describe("mutations", () => {
  describe("uefnArchiveBranch → commands.call(repository.archive)", () => {
    const makeDeps = (
      branchList: readonly Branch[]
    ): {
      dataGet: ReturnType<typeof vi.fn>;
      call: ReturnType<typeof vi.fn>;
      warn: ReturnType<typeof vi.fn>;
      deps: Parameters<typeof createArchiveBranchHandler>[0];
    } => {
      const dataGet = vi.fn(async () => branchList);
      const call = vi.fn(async () => undefined);
      const warn = vi.fn((_message: string, ..._args: unknown[]) => undefined);
      return {
        dataGet,
        call,
        warn,
        deps: {
          data: { get: dataGet } as never,
          commands: { call } as never,
          log: { warn },
        },
      };
    };

    it("resolves the branch id to its name and calls commands.call(repository.archive) with the name", async () => {
      const { call, deps } = makeDeps([
        B({ id: "a", name: "alpha" }),
        B({ id: "b", name: "beta" }),
      ]);
      const handler = createArchiveBranchHandler(deps);

      handler("cmd-1", { id: "b" });
      await tick();

      expect(call).toHaveBeenCalledTimes(1);
      expect(call).toHaveBeenCalledWith("repository.archive", {
        branchName: "beta",
      });
    });

    it("guards a missing id: no call, no throw, logs a warning", async () => {
      const { dataGet, call, warn, deps } = makeDeps([
        B({ id: "a", name: "alpha" }),
      ]);
      const handler = createArchiveBranchHandler(deps);

      expect(() => handler("cmd-2", {})).not.toThrow();
      await tick();

      expect(dataGet).not.toHaveBeenCalled();
      expect(call).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it("guards a non-string id", async () => {
      const { call, deps } = makeDeps([B({ id: "a", name: "alpha" })]);
      const handler = createArchiveBranchHandler(deps);

      handler("cmd-3", { id: 42 });
      await tick();

      expect(call).not.toHaveBeenCalled();
    });

    it("guards an empty-string id", async () => {
      const { dataGet, call, deps } = makeDeps([B({ id: "a", name: "alpha" })]);
      const handler = createArchiveBranchHandler(deps);

      handler("cmd-4", { id: "" });
      await tick();

      expect(dataGet).not.toHaveBeenCalled();
      expect(call).not.toHaveBeenCalled();
    });

    it("guards an id that resolves to no branch: no call, logs a warning", async () => {
      const { call, warn, deps } = makeDeps([B({ id: "a", name: "alpha" })]);
      const handler = createArchiveBranchHandler(deps);

      handler("cmd-5", { id: "missing" });
      await tick();

      expect(call).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
    });
  });

  describe("uefnRevisionSync → commands.call(repository.syncToRevision)", () => {
    const makeDeps = (): {
      call: ReturnType<typeof vi.fn>;
      warn: ReturnType<typeof vi.fn>;
      deps: Parameters<typeof createRevisionSyncHandler>[0];
    } => {
      const call = vi.fn(async () => undefined);
      const warn = vi.fn((_message: string, ..._args: unknown[]) => undefined);
      return {
        call,
        warn,
        deps: { commands: { call } as never, log: { warn } },
      };
    };

    it("calls commands.call(repository.syncToRevision) with the revisionId", () => {
      const { call, deps } = makeDeps();
      const handler = createRevisionSyncHandler(deps);

      handler("cmd-1", { revisionId: "hash-1" });

      expect(call).toHaveBeenCalledTimes(1);
      expect(call).toHaveBeenCalledWith("repository.syncToRevision", {
        revision: "hash-1",
      });
    });

    it("guards a missing revisionId: no sync, no throw, logs a warning", () => {
      const { call, warn, deps } = makeDeps();
      const handler = createRevisionSyncHandler(deps);

      expect(() => handler("cmd-2", {})).not.toThrow();

      expect(call).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it("guards a non-string revisionId", () => {
      const { call, deps } = makeDeps();
      const handler = createRevisionSyncHandler(deps);

      handler("cmd-3", { revisionId: 7 });

      expect(call).not.toHaveBeenCalled();
    });

    it("guards an empty-string revisionId", () => {
      const { call, deps } = makeDeps();
      const handler = createRevisionSyncHandler(deps);

      handler("cmd-4", { revisionId: "" });

      expect(call).not.toHaveBeenCalled();
    });
  });
});
