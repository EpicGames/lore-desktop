// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

import { makeBranchGroupRef } from "./branchGroupRef";

import type { IBranchStateController } from "../../utils/graph/branchStateController";

const stubController = () => {
  const register = vi.fn();
  const unregister = vi.fn();
  const controller = {
    register,
    unregister,
  } as unknown as IBranchStateController;
  return { controller, register, unregister };
};

const makeEl = () => ({}) as SVGGElement;

describe("makeBranchGroupRef", () => {
  it("registers the element with its branch and layer on mount", () => {
    const { controller, register, unregister } = stubController();
    const el = makeEl();

    makeBranchGroupRef(controller, "feature", "nodes")(el);

    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith("feature", "nodes", el);
    expect(unregister).not.toHaveBeenCalled();
  });

  it("unregisters the previous element when the element changes", () => {
    const { controller, register, unregister } = stubController();
    const first = makeEl();
    const second = makeEl();
    const ref = makeBranchGroupRef(controller, "feature", "edges");

    ref(first);
    ref(second);

    expect(unregister).toHaveBeenCalledTimes(1);
    expect(unregister).toHaveBeenCalledWith("feature", "edges", first);
    expect(register).toHaveBeenLastCalledWith("feature", "edges", second);
  });

  it("unregisters the element when it becomes null", () => {
    const { controller, register, unregister } = stubController();
    const el = makeEl();
    const ref = makeBranchGroupRef(controller, "feature", "overlays");

    ref(el);
    ref(null);

    expect(unregister).toHaveBeenCalledTimes(1);
    expect(unregister).toHaveBeenCalledWith("feature", "overlays", el);
    expect(register).toHaveBeenCalledTimes(1);
  });

  it("does not register the same element twice", () => {
    const { controller, register, unregister } = stubController();
    const el = makeEl();
    const ref = makeBranchGroupRef(controller, "feature", "edges");

    ref(el);
    ref(el);

    expect(register).toHaveBeenCalledTimes(1);
    expect(unregister).not.toHaveBeenCalled();
  });

  it("returns a no-op when the controller is null", () => {
    const ref = makeBranchGroupRef(null, "feature", "edges");

    expect(() => {
      ref(makeEl());
      ref(null);
    }).not.toThrow();
  });
});
