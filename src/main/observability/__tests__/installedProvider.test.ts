// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import http from "node:http";
import https from "node:https";
import net from "node:net";

import { afterEach, describe, expect, it, vi } from "vitest";

import { installedProvider } from "../installedProvider";

import type { JournalDropRecord } from "../types";

const record: JournalDropRecord = {
  kind: "journalDrop",
  schemaVersion: 1,
  timestamp: new Date(0).toISOString(),
  dropped: 1,
};

async function invokeEveryMember(): Promise<void> {
  installedProvider.startSession({
    appVersion: "1.0.0",
    platform: "darwin",
    arch: "arm64",
  });
  installedProvider.event("stall", { ms: 10 });
  installedProvider.metric("timing", 1, "ms", { kind: "x" });
  installedProvider.reportError(
    { type: "Error", message: "boom", fingerprint: "f" },
    { where: "test" }
  );
  installedProvider.record(record);
  installedProvider.crashReporterOptions();
  installedProvider.setEnabled(true);
  installedProvider.setEnabled(false);
  await installedProvider.flush(100);
  installedProvider.endSession("quit");
  await installedProvider.shutdown(100);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("installedProvider", () => {
  it("reports no remote or crash upload capability", () => {
    expect(installedProvider.capabilities.remote).toBe(false);
    expect(installedProvider.capabilities.crashUpload).toBe(false);
  });

  it("returns no crash reporter options", () => {
    expect(installedProvider.crashReporterOptions()).toBeUndefined();
  });

  it("accepts every call without throwing", async () => {
    await expect(invokeEveryMember()).resolves.toBeUndefined();
  });

  it("resolves flush and shutdown", async () => {
    await expect(installedProvider.flush(0)).resolves.toBeUndefined();
    await expect(installedProvider.shutdown(0)).resolves.toBeUndefined();
  });

  it("opens no connection", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const spies = [
      vi.spyOn(http, "request"),
      vi.spyOn(http, "get"),
      vi.spyOn(https, "request"),
      vi.spyOn(https, "get"),
      vi.spyOn(net, "connect"),
      vi.spyOn(net, "createConnection"),
    ];

    try {
      await invokeEveryMember();
    } finally {
      vi.unstubAllGlobals();
    }

    expect(fetchSpy).not.toHaveBeenCalled();
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
