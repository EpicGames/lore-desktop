// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import {
  ensurePluginRegistryUserDisabledColumn,
  type MigrationDb,
} from "../pluginRegistryMigrations";

describe("ensurePluginRegistryUserDisabledColumn", () => {
  it("adds user_disabled column when absent", () => {
    const prepareMock = vi.fn();
    const runMock = vi.fn();
    const fakeDb: MigrationDb = {
      pragma: vi.fn(() => [
        { name: "id" },
        { name: "source" },
        { name: "enabled" },
      ]),
      prepare: prepareMock.mockReturnValue({ run: runMock }),
    };

    ensurePluginRegistryUserDisabledColumn(fakeDb);

    expect(prepareMock).toHaveBeenCalledWith(
      "ALTER TABLE plugin_registry ADD COLUMN user_disabled INTEGER NOT NULL DEFAULT 0"
    );
    expect(runMock).toHaveBeenCalledOnce();
  });

  it("does nothing when user_disabled column exists", () => {
    const prepareMock = vi.fn();
    const runMock = vi.fn();
    const fakeDb: MigrationDb = {
      pragma: vi.fn(() => [
        { name: "id" },
        { name: "source" },
        { name: "enabled" },
        { name: "user_disabled" },
      ]),
      prepare: prepareMock.mockReturnValue({ run: runMock }),
    };

    ensurePluginRegistryUserDisabledColumn(fakeDb);

    expect(prepareMock).not.toHaveBeenCalled();
    expect(runMock).not.toHaveBeenCalled();
  });

  it("is idempotent when called twice", () => {
    const prepareMock = vi.fn();
    const runMock = vi.fn();
    let callCount = 0;

    const fakeDb: MigrationDb = {
      pragma: vi.fn(() => {
        callCount++;
        if (callCount === 1) {
          return [{ name: "id" }, { name: "source" }, { name: "enabled" }];
        }
        // After first call, pretend column exists
        return [
          { name: "id" },
          { name: "source" },
          { name: "enabled" },
          { name: "user_disabled" },
        ];
      }),
      prepare: prepareMock.mockReturnValue({ run: runMock }),
    };

    ensurePluginRegistryUserDisabledColumn(fakeDb);
    ensurePluginRegistryUserDisabledColumn(fakeDb);

    // Only one ALTER should be prepared and run across both calls
    expect(prepareMock).toHaveBeenCalledTimes(1);
    expect(runMock).toHaveBeenCalledTimes(1);
  });
});
