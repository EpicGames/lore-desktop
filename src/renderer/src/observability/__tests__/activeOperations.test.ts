// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  getActiveOperation,
  replaceActiveOperation,
  resetActiveOperationsForTests,
  setActiveOperation,
} from "../activeOperations";
import { openOperation } from "../operation";

beforeEach(() => {
  (window as unknown as { api: unknown }).api = undefined;
  resetActiveOperationsForTests();
});

describe("active operations", () => {
  it("sets, gets and clears a slot per kind", () => {
    const op = openOperation("selectFile", "user");

    setActiveOperation("selectFile", op);

    expect(getActiveOperation("selectFile")).toBe(op);
    expect(getActiveOperation("sync")).toBeUndefined();
    setActiveOperation("selectFile", undefined);
    expect(getActiveOperation("selectFile")).toBeUndefined();
  });

  it("reads a done handle back as undefined", () => {
    const op = openOperation("selectFile", "user");
    setActiveOperation("selectFile", op);

    op.settle("ok");

    expect(getActiveOperation("selectFile")).toBeUndefined();
  });

  it("replace returns the previous live handle and installs the next", () => {
    const first = openOperation("selectFile", "user");
    const second = openOperation("selectFile", "user");

    expect(replaceActiveOperation("selectFile", first)).toBeUndefined();
    expect(replaceActiveOperation("selectFile", second)).toBe(first);
    expect(getActiveOperation("selectFile")).toBe(second);
  });

  it("replace returns undefined when the previous handle is done", () => {
    const first = openOperation("selectFile", "user");
    replaceActiveOperation("selectFile", first);
    first.settle("error");

    const second = openOperation("selectFile", "user");

    expect(replaceActiveOperation("selectFile", second)).toBeUndefined();
  });

  it("replace with the same handle returns undefined", () => {
    const op = openOperation("selectFile", "user");
    replaceActiveOperation("selectFile", op);

    expect(replaceActiveOperation("selectFile", op)).toBeUndefined();
    expect(getActiveOperation("selectFile")).toBe(op);
  });
});
