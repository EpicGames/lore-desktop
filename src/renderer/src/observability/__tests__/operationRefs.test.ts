// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { NOOP_OPERATION, openOperation } from "../operation";
import {
  fromOperationRef,
  resetOperationRefsForTests,
  toOperationRef,
} from "../operationRefs";

beforeEach(() => {
  (window as unknown as { api: unknown }).api = undefined;
  resetOperationRefsForTests();
});

describe("operation refs", () => {
  it("round-trips a handle through a stable string ref", () => {
    const op = openOperation("selectFile", "user");

    const ref = toOperationRef(op);

    expect(ref).toBe("op-1");
    expect(toOperationRef(op)).toBe(ref);
    expect(fromOperationRef(ref)).toBe(op);
    expect(toOperationRef(openOperation("sync", "user"))).toBe("op-2");
  });

  it.each([undefined, null, 1, {}, "op-99", "", "__proto__", "toString"])(
    "returns undefined for unknown ref %p",
    (ref) => {
      toOperationRef(openOperation("selectFile", "user"));

      expect(fromOperationRef(ref)).toBeUndefined();
    }
  );

  it("returns undefined for a settled or superseded handle", () => {
    const settled = openOperation("selectFile", "user");
    const superseded = openOperation("selectFile", "user");
    const settledRef = toOperationRef(settled);
    const supersededRef = toOperationRef(superseded);

    settled.settle("ok");
    superseded.supersededBy(openOperation("selectFile", "user"));

    expect(fromOperationRef(settledRef)).toBeUndefined();
    expect(fromOperationRef(supersededRef)).toBeUndefined();
  });

  it("maps NOOP_OPERATION to an empty ref that resolves to undefined", () => {
    expect(toOperationRef(NOOP_OPERATION)).toBe("");
    expect(fromOperationRef("")).toBeUndefined();
  });

  it("prunes done handles before live ones past 512 entries", () => {
    const first = openOperation("selectFile", "user");
    const firstRef = toOperationRef(first);
    const done = openOperation("selectFile", "user");
    const doneRef = toOperationRef(done);
    done.settle("ok");
    for (let i = 0; i < 510; i++) {
      toOperationRef(openOperation("selectFile", "user"));
    }

    const overflow = openOperation("selectFile", "user");
    const overflowRef = toOperationRef(overflow);

    expect(fromOperationRef(firstRef)).toBe(first);
    expect(fromOperationRef(doneRef)).toBeUndefined();
    expect(fromOperationRef(overflowRef)).toBe(overflow);
  });

  it("evicts the oldest live handle when none are done", () => {
    const handles = Array.from({ length: 513 }, () =>
      openOperation("selectFile", "user")
    );
    const refs = handles.map(toOperationRef);

    expect(fromOperationRef(refs[0])).toBeUndefined();
    expect(fromOperationRef(refs[1])).toBe(handles[1]);
    expect(fromOperationRef(refs[512])).toBe(handles[512]);
  });
});
