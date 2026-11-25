// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureAuthenticated } from "./ensureAuthenticated";

import type { AwaitLoreInvokeOptions } from "@renderer/utils/awaitLoreInvoke";

const SERVER_URL = "https://lore.example.com";

const awaitLoreInvokeMock = vi.fn();

vi.mock("@renderer/utils/awaitLoreInvoke", () => ({
  awaitLoreInvoke: (options: AwaitLoreInvokeOptions<unknown>) =>
    awaitLoreInvokeMock(options),
}));

beforeEach(() => {
  awaitLoreInvokeMock.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

function invokedArgs() {
  return awaitLoreInvokeMock.mock.calls.map(
    ([options]: [AwaitLoreInvokeOptions<unknown>]) => options.args
  );
}

describe("ensureAuthenticated", () => {
  it("asks lore to reuse a valid stored login for the server", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await ensureAuthenticated(SERVER_URL);

    expect(invokedArgs()).toEqual([
      expect.objectContaining({
        loreLibCall: "authLoginInteractive",
        repositoryPath: "",
        loreLibArgs: {
          noBrowser: false,
          remoteUrl: SERVER_URL,
          reuseSession: true,
        },
      }),
    ]);
  });

  it("treats an authless server's login rejection as success, not an error", async () => {
    awaitLoreInvokeMock.mockRejectedValue(
      new Error("no auth endpoint available")
    );

    await expect(ensureAuthenticated(SERVER_URL)).resolves.toBeUndefined();
  });

  it("shares one login between concurrent callers for the same server", async () => {
    let finishLogin: () => void = () => {};
    awaitLoreInvokeMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          finishLogin = () => resolve({ status: 0 });
        })
    );

    const first = ensureAuthenticated(SERVER_URL);
    const second = ensureAuthenticated(SERVER_URL);
    finishLogin();
    await Promise.all([first, second]);

    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(1);
  });

  it("checks again once the previous check has settled", async () => {
    awaitLoreInvokeMock.mockResolvedValue({ status: 0 });

    await ensureAuthenticated(SERVER_URL);
    await ensureAuthenticated(SERVER_URL);

    expect(awaitLoreInvokeMock).toHaveBeenCalledTimes(2);
  });

  it("rethrows a real login failure", async () => {
    awaitLoreInvokeMock.mockRejectedValue(new Error("Network unreachable"));

    await expect(ensureAuthenticated(SERVER_URL)).rejects.toThrow(
      "Network unreachable"
    );
  });
});
