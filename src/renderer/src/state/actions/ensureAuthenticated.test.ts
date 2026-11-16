// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureAuthenticated } from "./ensureAuthenticated";

import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const SERVER_URL = "https://lore.example.com";

const awaitLoreInvokeMock = vi.fn();
const clearAuthIdentityMock = vi.fn().mockResolvedValue(undefined);

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

vi.mock("./clearAuthIdentity", () => ({
  clearAuthIdentity: (args: unknown) => clearAuthIdentityMock(args),
}));

beforeEach(() => {
  awaitLoreInvokeMock.mockReset();
  clearAuthIdentityMock.mockClear();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("ensureAuthenticated", () => {
  it("does nothing further when a valid token is already held", async () => {
    awaitLoreInvokeMock.mockImplementation(
      (options: AwaitLoreInvokeOptions<unknown>) => {
        options.onEvent?.({
          tag: LoreEventTag.AUTH_USER_TOKEN,
          data: { id: "user-1", token: "t", expires: Date.now() + 3_600_000 },
        } as never);
        options.onEvent?.({
          tag: LoreEventTag.COMPLETE,
          data: { status: 0 },
        } as never);
        return Promise.resolve({ status: 0 });
      }
    );

    await ensureAuthenticated(SERVER_URL);

    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    expect(calls).toEqual(["authLocalUserInfo"]);
  });

  it("logs in interactively when no token is held", async () => {
    awaitLoreInvokeMock.mockImplementation(
      (options: AwaitLoreInvokeOptions<unknown>) => {
        if (options.args.loreLibCall === "authLocalUserInfo") {
          options.onEvent?.({
            tag: LoreEventTag.COMPLETE,
            data: { status: 12 }, // COMPLETE_STATUS_NOT_AUTHENTICATED
          } as never);
          return Promise.resolve({ status: 12 });
        }
        return Promise.resolve({ status: 0 });
      }
    );

    await ensureAuthenticated(SERVER_URL);

    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    expect(calls).toEqual(["authLocalUserInfo", "authLoginInteractive"]);
    expect(clearAuthIdentityMock).not.toHaveBeenCalled();
  });

  it("clears the cached identity before re-login when the token was rejected", async () => {
    awaitLoreInvokeMock.mockImplementation(
      (options: AwaitLoreInvokeOptions<unknown>) => {
        if (options.args.loreLibCall === "authLocalUserInfo") {
          options.onEvent?.({
            tag: LoreEventTag.AUTH_USER_TOKEN,
            data: { id: "user-1", token: "t", expires: Date.now() + 1 },
          } as never);
          options.onEvent?.({
            tag: LoreEventTag.COMPLETE,
            data: { status: 7 }, // COMPLETE_STATUS_NOT_AUTHORIZED
          } as never);
          return Promise.resolve({ status: 7 });
        }
        return Promise.resolve({ status: 0 });
      }
    );

    await ensureAuthenticated(SERVER_URL);

    expect(clearAuthIdentityMock).toHaveBeenCalledWith(
      expect.objectContaining({ authUrl: SERVER_URL, userId: "user-1" })
    );
    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    expect(calls).toEqual(["authLocalUserInfo", "authLoginInteractive"]);
  });

  it("treats an authless server's login rejection as success, not an error", async () => {
    awaitLoreInvokeMock.mockImplementation(
      (options: AwaitLoreInvokeOptions<unknown>) => {
        if (options.args.loreLibCall === "authLocalUserInfo") {
          options.onEvent?.({
            tag: LoreEventTag.COMPLETE,
            data: { status: 12 },
          } as never);
          return Promise.resolve({ status: 12 });
        }
        return Promise.reject(new Error("no auth endpoint available"));
      }
    );

    await expect(ensureAuthenticated(SERVER_URL)).resolves.toBeUndefined();
  });

  it("shares one login between concurrent callers for the same server", async () => {
    let finishLogin: () => void = () => {};
    awaitLoreInvokeMock.mockImplementation(
      (options: AwaitLoreInvokeOptions<unknown>) => {
        if (options.args.loreLibCall === "authLocalUserInfo") {
          options.onEvent?.({
            tag: LoreEventTag.COMPLETE,
            data: { status: 12 },
          } as never);
          return Promise.resolve({ status: 12 });
        }
        return new Promise((resolve) => {
          finishLogin = () => resolve({ status: 0 });
        });
      }
    );

    const first = ensureAuthenticated(SERVER_URL);
    const second = ensureAuthenticated(SERVER_URL);
    await vi.waitFor(() =>
      expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(2)
    );
    finishLogin();
    await Promise.all([first, second]);

    const calls = awaitLoreInvokeMock.mock.calls.map(
      ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args.loreLibCall
    );
    expect(calls).toEqual(["authLocalUserInfo", "authLoginInteractive"]);
  });

  it("checks again once the previous check has settled", async () => {
    awaitLoreInvokeMock.mockImplementation(
      (options: AwaitLoreInvokeOptions<unknown>) => {
        options.onEvent?.({
          tag: LoreEventTag.AUTH_USER_TOKEN,
          data: { id: "user-1", token: "t", expires: Date.now() + 3_600_000 },
        } as never);
        options.onEvent?.({
          tag: LoreEventTag.COMPLETE,
          data: { status: 0 },
        } as never);
        return Promise.resolve({ status: 0 });
      }
    );

    await ensureAuthenticated(SERVER_URL);
    await ensureAuthenticated(SERVER_URL);

    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(2);
  });

  it("rethrows a real login failure", async () => {
    awaitLoreInvokeMock.mockImplementation(
      (options: AwaitLoreInvokeOptions<unknown>) => {
        if (options.args.loreLibCall === "authLocalUserInfo") {
          options.onEvent?.({
            tag: LoreEventTag.COMPLETE,
            data: { status: 12 },
          } as never);
          return Promise.resolve({ status: 12 });
        }
        return Promise.reject(new Error("Network unreachable"));
      }
    );

    await expect(ensureAuthenticated(SERVER_URL)).rejects.toThrow(
      "Network unreachable"
    );
  });
});
