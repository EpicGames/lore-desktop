// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ipcEvent } from "@shared/ipcEvents";

import type { Api } from "./index";

const send = vi.fn();
const exposed: Record<string, unknown> = Object.create(null);

vi.mock("electron", () => ({
  contextBridge: {
    exposeInMainWorld: (key: string, value: unknown) => {
      exposed[key] = value;
    },
  },
  ipcRenderer: { send, on: vi.fn(), invoke: vi.fn(), removeListener: vi.fn() },
}));

vi.mock("@electron-toolkit/preload", () => ({ electronAPI: {} }));

describe("preload api.loreCancel", () => {
  let api: Api;

  beforeAll(async () => {
    Object.defineProperty(process, "contextIsolated", {
      value: true,
      configurable: true,
    });
    await import("./index");
    api = exposed.api as Api;
  });

  beforeEach(() => {
    send.mockClear();
  });

  it.each(["branchSwitch", "superseded"] as const)(
    "forwards the %s reason over IPC",
    (reason) => {
      api.loreCancel("cmd-1", reason);

      expect(send).toHaveBeenCalledTimes(1);
      expect(send).toHaveBeenCalledWith(
        ipcEvent.LORE_INVOKE_CANCEL,
        "cmd-1",
        reason
      );
    }
  );

  it("sends no reason when none is given", () => {
    api.loreCancel("cmd-2");

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      ipcEvent.LORE_INVOKE_CANCEL,
      "cmd-2",
      undefined
    );
  });
});
