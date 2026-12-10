// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";

import { markFirstUsable, resetFirstUsableForTests } from "../markFirstUsable";

describe("markFirstUsable", () => {
  let mockRecordObservability: ReturnType<typeof vi.fn>;
  let originalApi: typeof window.api;

  beforeEach(() => {
    originalApi = window.api;
    mockRecordObservability = vi.fn();
    window.api = {
      ...originalApi,
      recordObservability: mockRecordObservability,
    } as typeof window.api;
    resetFirstUsableForTests();
  });

  afterEach(() => {
    window.api = originalApi;
    vi.clearAllMocks();
  });

  it("sends firstUsable payload exactly once", () => {
    markFirstUsable("tree");

    expect(mockRecordObservability).toHaveBeenCalledOnce();
    const call = mockRecordObservability.mock.calls[0][0];
    expect(call.kind).toBe("firstUsable");
    expect(call.screen).toBe("tree");
    expect(typeof call.at).toBe("number");
    expect(Number.isFinite(call.at)).toBe(true);
  });

  it("ignores subsequent calls after the first", () => {
    markFirstUsable("tree");
    markFirstUsable("repositoryList");
    markFirstUsable("tree");

    expect(mockRecordObservability).toHaveBeenCalledOnce();
  });

  it("sends the correct screen value", () => {
    resetFirstUsableForTests();
    markFirstUsable("repositoryList");

    expect(mockRecordObservability).toHaveBeenCalledOnce();
    const call = mockRecordObservability.mock.calls[0][0];
    expect(call.screen).toBe("repositoryList");
  });

  it("works when recordObservability is missing", () => {
    window.api = {
      ...originalApi,
      recordObservability: undefined,
    } as Partial<typeof window.api> as typeof window.api;

    expect(() => markFirstUsable("tree")).not.toThrow();
  });

  it("swallows a throwing recordObservability", () => {
    mockRecordObservability.mockImplementation(() => {
      throw new Error("Test error");
    });

    expect(() => markFirstUsable("tree")).not.toThrow();
  });
});
