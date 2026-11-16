// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it } from "vitest";

import {
  __resetPluginPathRegistryForTests,
  getPluginPath,
  removePluginPath,
  setPluginPath,
  setPluginPaths,
} from "../pluginPathRegistry";

describe("pluginPathRegistry", () => {
  afterEach(() => {
    __resetPluginPathRegistryForTests();
  });
  it("returns null for an unregistered plugin id", () => {
    expect(getPluginPath("unknown-plugin")).toBeNull();
  });

  it("returns the registered path for a known plugin id", () => {
    setPluginPaths({ "my-plugin": "/path/to/plugin" });
    expect(getPluginPath("my-plugin")).toBe("/path/to/plugin");
  });

  it("returns null for a prototype-name plugin id when not registered", () => {
    // Regression: prototype pollution via plugin ids.
    // getPluginPath("toString") should return null, not Object.prototype.toString.
    expect(getPluginPath("toString")).toBeNull();
    expect(getPluginPath("constructor")).toBeNull();
    expect(getPluginPath("__proto__")).toBeNull();
    expect(getPluginPath("hasOwnProperty")).toBeNull();
  });

  it("returns the registered path for a prototype-name plugin id when set", () => {
    // Regression: prototype pollution via plugin ids.
    // setPluginPaths({ toString: "/x" }) should register the path,
    // and getPluginPath("toString") should return "/x", not a function.
    setPluginPaths({ toString: "/path/to/toString-plugin" });
    const result = getPluginPath("toString");
    expect(result).toBe("/path/to/toString-plugin");
    expect(typeof result).toBe("string");
  });

  it("handles multiple prototype-name plugin ids", () => {
    setPluginPaths({
      constructor: "/path/to/constructor",
      hasOwnProperty: "/path/to/hasOwnProperty",
      toString: "/path/to/toString",
    });
    expect(getPluginPath("constructor")).toBe("/path/to/constructor");
    expect(getPluginPath("hasOwnProperty")).toBe("/path/to/hasOwnProperty");
    expect(getPluginPath("toString")).toBe("/path/to/toString");
  });
});

describe("pluginPathRegistry — single-plugin set/remove", () => {
  afterEach(() => {
    __resetPluginPathRegistryForTests();
  });

  it("returns the path registered by setPluginPath", () => {
    setPluginPath("my-plugin", "/path/to/plugin");
    expect(getPluginPath("my-plugin")).toBe("/path/to/plugin");
  });

  it("overwrites an existing path", () => {
    setPluginPaths({ "my-plugin": "/old/path" });
    setPluginPath("my-plugin", "/new/path");
    expect(getPluginPath("my-plugin")).toBe("/new/path");
  });

  it("returns null after removePluginPath", () => {
    setPluginPath("my-plugin", "/path/to/plugin");
    removePluginPath("my-plugin");
    expect(getPluginPath("my-plugin")).toBeNull();
  });

  it("leaves other plugins' paths intact when one is removed", () => {
    setPluginPaths({ a: "/path/a", b: "/path/b" });
    removePluginPath("a");
    expect(getPluginPath("a")).toBeNull();
    expect(getPluginPath("b")).toBe("/path/b");
  });

  it("does not throw when removing an unregistered plugin id", () => {
    expect(() => removePluginPath("never-registered")).not.toThrow();
    expect(getPluginPath("never-registered")).toBeNull();
  });

  it("treats prototype-name plugin ids as ordinary keys", () => {
    // Regression: prototype pollution via plugin ids. "__proto__" must
    // become an own property, not reassign the registry's prototype.
    setPluginPath("__proto__", "/path/to/proto-plugin");
    setPluginPath("toString", "/path/to/toString-plugin");
    expect(getPluginPath("__proto__")).toBe("/path/to/proto-plugin");
    expect(getPluginPath("toString")).toBe("/path/to/toString-plugin");

    removePluginPath("__proto__");
    expect(getPluginPath("__proto__")).toBeNull();
    // Removing one prototype-named key must not disturb the other.
    expect(getPluginPath("toString")).toBe("/path/to/toString-plugin");

    removePluginPath("toString");
    expect(getPluginPath("toString")).toBeNull();
  });
});
