// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { boundWalk, createHeldWalkQueue, isBoundedWalk } from "./walkBounding";
import { DATED_FETCH_CAP } from "../../utils/graph/constants";

describe("walkBounding", () => {
  describe("isBoundedWalk", () => {
    it("treats a walk without date or length as unbounded", () => {
      expect(isBoundedWalk({ branchId: "b" })).toBe(false);
    });

    it("treats date 0 as unbounded because Lore reads it as undated", () => {
      expect(isBoundedWalk({ branchId: "b", date: 0 })).toBe(false);
      expect(isBoundedWalk({ branchId: "b", date: -5 })).toBe(false);
    });

    it("treats a positive date as bounded", () => {
      expect(isBoundedWalk({ branchId: "b", date: 1 })).toBe(true);
    });

    it("treats -1 and 0 lengths as unbounded and a positive length as bounded", () => {
      expect(isBoundedWalk({ branchId: "b", length: -1 })).toBe(false);
      expect(isBoundedWalk({ branchId: "b", length: 0 })).toBe(false);
      expect(isBoundedWalk({ branchId: "b", length: 1 })).toBe(true);
    });
  });

  describe("boundWalk", () => {
    it("adds the cutoff date when one is known", () => {
      expect(boundWalk({ branchId: "b", length: -1 }, 1000)).toEqual({
        branchId: "b",
        length: -1,
        date: 1000,
      });
    });

    it("caps the length when no usable cutoff exists", () => {
      expect(boundWalk({ branchId: "b" }, null)).toEqual({
        branchId: "b",
        length: DATED_FETCH_CAP,
      });
      expect(boundWalk({ branchId: "b", length: -1 }, 0)).toEqual({
        branchId: "b",
        length: DATED_FETCH_CAP,
      });
    });

    it("keeps an already finite length when no cutoff exists", () => {
      const walk = { branchId: "b", length: 25 };
      expect(boundWalk(walk, null)).toBe(walk);
    });
  });

  describe("createHeldWalkQueue", () => {
    it("holds one walk per location, branch and start revision", () => {
      const queue = createHeldWalkQueue();
      expect(queue.hold({ branchId: "b", onlyRemote: true }, false)).toBe(true);
      expect(queue.hold({ branchId: "b", onlyRemote: true }, false)).toBe(
        false
      );
      expect(queue.hold({ branchId: "b", onlyLocal: true }, false)).toBe(true);
      expect(
        queue.hold({ branchId: "b", revisionId: "r", onlyRemote: true }, false)
      ).toBe(true);
      expect(queue.release()).toHaveLength(3);
    });

    it("releases walks in hold order with their parent-resolution flag and empties the queue", () => {
      const queue = createHeldWalkQueue();
      queue.hold({ branchId: "a" }, false);
      queue.hold({ revisionId: "p", branchId: "x", onlyRemote: true }, true);

      expect(queue.release()).toEqual([
        { payload: { branchId: "a" }, isParentResolution: false },
        {
          payload: { revisionId: "p", branchId: "x", onlyRemote: true },
          isParentResolution: true,
        },
      ]);
      expect(queue.release()).toEqual([]);
    });

    it("holds a walk again after the queue was released", () => {
      const queue = createHeldWalkQueue();
      queue.hold({ branchId: "a" }, false);
      queue.release();
      expect(queue.hold({ branchId: "a" }, false)).toBe(true);
    });

    it("keeps a branch named like an Object.prototype key distinct", () => {
      const queue = createHeldWalkQueue();
      expect(queue.hold({ branchId: "__proto__" }, false)).toBe(true);
      expect(queue.hold({ branchId: "__proto__" }, false)).toBe(false);
      expect(queue.release()).toHaveLength(1);
    });

    it("drops held walks on reset", () => {
      const queue = createHeldWalkQueue();
      queue.hold({ branchId: "a" }, false);
      queue.reset();
      expect(queue.release()).toEqual([]);
      expect(queue.hold({ branchId: "a" }, false)).toBe(true);
    });
  });
});
