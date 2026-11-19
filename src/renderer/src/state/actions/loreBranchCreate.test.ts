// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { hashRepositoryPath } from "@renderer/utils/hashRepositoryPath";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loreBranchCreate } from "./loreBranchCreate";

import type { RootState } from "../store";
import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const awaitLoreInvokeMock = vi.fn();
const loreBranchSwitchMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

vi.mock("./loreBranchSwitch", () => ({
  loreBranchSwitch: (args: unknown) => loreBranchSwitchMock(args),
}));

beforeEach(() => {
  awaitLoreInvokeMock.mockResolvedValue({ status: 0 });
  loreBranchSwitchMock.mockImplementation((args: unknown) => ({
    type: "lore/branchSwitch",
    payload: args,
  }));
});

afterEach(() => {
  vi.clearAllMocks();
});

const REPOSITORY_PATH = "/repo";

const stateWith =
  (isLocalOnly?: boolean): (() => RootState) =>
  () =>
    ({
      repositories: {
        list: { [hashRepositoryPath(REPOSITORY_PATH)]: { isLocalOnly } },
      },
    }) as unknown as RootState;

const run = (
  request: { branch: string; id?: string; baseBranch?: string },
  options: { isLocalOnly?: boolean; dispatch?: ReturnType<typeof vi.fn> } = {}
) =>
  loreBranchCreate({
    repositoryPath: REPOSITORY_PATH,
    repositoryId: "repo-1",
    ...request,
  })(options.dispatch ?? vi.fn(), stateWith(options.isLocalOnly), undefined);

describe("loreBranchCreate", () => {
  // The id is what makes lore revive the archived branch rather than start a
  // fresh one under the same name.
  it("passes an explicit id through to lore", async () => {
    await run({ branch: "feature/x", id: "abc123" });

    const { args } = awaitLoreInvokeMock.mock.calls[0][0];
    expect(args.loreLibArgs).toEqual({ branch: "feature/x", id: "abc123" });
  });

  it("omits the id for a plain create", async () => {
    await run({ branch: "feature/x" });

    const { args } = awaitLoreInvokeMock.mock.calls[0][0];
    expect(args.loreLibArgs).toEqual({ branch: "feature/x" });
  });

  it("runs branchCreate offline for a local-only repository", async () => {
    await run({ branch: "feature/x" }, { isLocalOnly: true });

    const { args } = awaitLoreInvokeMock.mock.calls[0][0];
    expect(args.loreLibCall).toBe("branchCreate");
    expect(args.loreGlobalArgs).toEqual({ offline: true });
  });

  it("leaves branchCreate online for a server-backed repository", async () => {
    await run({ branch: "feature/x" }, { isLocalOnly: false });

    const { args } = awaitLoreInvokeMock.mock.calls[0][0];
    expect(args.loreGlobalArgs).toBeUndefined();
  });

  it("switches to the base branch before creating", async () => {
    const order: string[] = [];
    // The thunk also dispatches its own pending/fulfilled actions; record only the switch.
    const dispatch = vi.fn((action: { type: string }) => {
      if (action.type === "lore/branchSwitch") order.push("switch");
      return { unwrap: () => Promise.resolve() };
    });
    awaitLoreInvokeMock.mockImplementation(async () => {
      order.push("create");
      return { status: 0 };
    });

    await run(
      { branch: "feature/x", baseBranch: "main" },
      { isLocalOnly: true, dispatch }
    );

    expect(loreBranchSwitchMock).toHaveBeenCalledWith({
      repositoryId: "repo-1",
      repositoryPath: REPOSITORY_PATH,
      branch: "main",
      showDeferredProgress: true,
    });
    expect(order).toEqual(["switch", "create"]);
    const { args } = awaitLoreInvokeMock.mock.calls[0][0];
    expect(args.loreGlobalArgs).toEqual({ offline: true });
  });

  it("runs branchCreate online when there is no entry for the repository", async () => {
    await run({ branch: "feature/x" }, { isLocalOnly: undefined });

    const { args } = awaitLoreInvokeMock.mock.calls[0][0];
    expect(args.loreLibCall).toBe("branchCreate");
    expect(args.loreGlobalArgs).toBeUndefined();
  });

  it("does not call branchCreate when the base-branch switch fails", async () => {
    const dispatch = vi.fn((action: { type: string }) => {
      if (action.type === "lore/branchSwitch") {
        return {
          unwrap: () => Promise.reject(new Error("Switch failed")),
        };
      }
      return { unwrap: () => Promise.resolve() };
    });

    const result = await run(
      { branch: "feature/x", baseBranch: "main" },
      { isLocalOnly: true, dispatch }
    );

    expect(result.meta.requestStatus).toBe("rejected");

    expect(awaitLoreInvokeMock).not.toHaveBeenCalledWith(
      expect.objectContaining({
        args: expect.objectContaining({
          loreLibCall: "branchCreate",
        }),
      })
    );
  });
});
