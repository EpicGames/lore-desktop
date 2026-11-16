// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { shell } from "electron";

import { openExternalLinks } from "./openExternalLinks";

import type { WebContents } from "electron";

vi.mock("electron", () => ({ shell: { openExternal: vi.fn() } }));
vi.mock("electron-log", () => ({ default: { info: vi.fn() } }));

type Handler = (event: { preventDefault: () => void }, url: string) => void;
type OpenHandler = (details: { url: string }) => { action: string };

const APP_URL = "file:///Applications/Lore/index.html";

function setup() {
  const handlers: Record<string, Handler> = {};
  let openHandler: OpenHandler | undefined;
  const webContents = {
    getURL: () => APP_URL,
    on: (name: string, handler: Handler) => {
      handlers[name] = handler;
    },
    setWindowOpenHandler: (handler: OpenHandler) => {
      openHandler = handler;
    },
  } as unknown as WebContents;
  openExternalLinks(webContents);

  const fire = (name: string, url: string) => {
    const event = { preventDefault: vi.fn() };
    handlers[name](event, url);
    return event;
  };
  return { fire, open: (url: string) => openHandler!({ url }) };
}

describe("openExternalLinks", () => {
  beforeEach(() => {
    vi.mocked(shell.openExternal).mockClear();
  });

  it.each([
    "file://attacker/share/evil.html",
    "file:///C:/Users/Public/x.html",
  ])("blocks and does not open %s", (url) => {
    const { fire } = setup();
    const event = fire("will-navigate", url);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it("blocks https navigation and opens it externally", () => {
    const { fire } = setup();
    const event = fire("will-navigate", "https://example.com/a");

    expect(event.preventDefault).toHaveBeenCalled();
    expect(shell.openExternal).toHaveBeenCalledWith("https://example.com/a");
  });

  it("allows same-URL navigation", () => {
    const { fire } = setup();
    const event = fire("will-navigate", APP_URL);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it("does not open javascript: URLs", () => {
    const { fire } = setup();
    const event = fire("will-navigate", "javascript:alert(1)");

    expect(event.preventDefault).toHaveBeenCalled();
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it("blocks will-redirect to file: URLs", () => {
    const { fire } = setup();
    const event = fire("will-redirect", "file://attacker/share/evil.html");

    expect(event.preventDefault).toHaveBeenCalled();
    expect(shell.openExternal).not.toHaveBeenCalled();
  });

  it("denies window.open and only opens http(s)", () => {
    const { open } = setup();

    expect(open("https://example.com")).toEqual({ action: "deny" });
    expect(open("file://attacker/share/evil.html")).toEqual({
      action: "deny",
    });
    expect(shell.openExternal).toHaveBeenCalledTimes(1);
    expect(shell.openExternal).toHaveBeenCalledWith("https://example.com");
  });
});
