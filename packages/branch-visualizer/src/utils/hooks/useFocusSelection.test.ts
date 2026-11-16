// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { renderHook } from "@testing-library/react";

import { useFocusSelection } from "./useFocusSelection";

import type { FocusTarget } from "../../state/slices/revisionsSlice";
import type { IBranchStateController } from "../graph/branchStateController";
import type { IBranchRenderRecord } from "../graph/renderTypes";

const record = (branchId: string, lane: number): IBranchRenderRecord => ({
  branchId,
  lane,
  laneY: lane * 48,
});

const records = (...ids: string[]): Record<string, IBranchRenderRecord> => {
  const result: Record<string, IBranchRenderRecord> = Object.create(null);
  ids.forEach((id, index) => {
    result[id] = record(id, index);
  });
  return result;
};

const stubController = () => {
  const setSelected = vi.fn();
  const controller: IBranchStateController = {
    register: vi.fn(),
    unregister: vi.fn(),
    setSelected,
    pulse: vi.fn(),
  };
  return { controller, setSelected };
};

interface IProps {
  focusTarget: FocusTarget | null;
  branchRecords: Record<string, IBranchRenderRecord>;
}

describe("useFocusSelection", () => {
  it("a focus target selects its branchId; a later target moves the selection; records without the selected branch clear it; records that go empty and come back with the same ids leave it cleared; records that still hold it keep it across rebuilds; a null controller is a no-op", () => {
    const { controller, setSelected } = stubController();
    const initial = records("main", "feature");
    const initialProps: IProps = { focusTarget: null, branchRecords: initial };
    const { rerender } = renderHook(
      ({ focusTarget, branchRecords }: IProps) =>
        useFocusSelection(controller, focusTarget, branchRecords),
      { initialProps }
    );
    expect(setSelected.mock.calls.filter(([id]) => id !== null)).toEqual([]);

    rerender({
      focusTarget: { revisionId: "f1", branchId: "feature" },
      branchRecords: initial,
    });
    expect(setSelected).toHaveBeenLastCalledWith("feature");
    rerender({ focusTarget: null, branchRecords: initial });
    expect(setSelected).toHaveBeenLastCalledWith("feature");

    const rebuilt = records("main", "feature", "other");
    setSelected.mockClear();
    rerender({ focusTarget: null, branchRecords: rebuilt });
    expect(setSelected.mock.calls).toEqual([["feature"]]);

    rerender({
      focusTarget: { revisionId: "m1", branchId: "main" },
      branchRecords: rebuilt,
    });
    expect(setSelected).toHaveBeenLastCalledWith("main");
    rerender({ focusTarget: null, branchRecords: rebuilt });

    rerender({ focusTarget: null, branchRecords: records("feature", "other") });
    expect(setSelected).toHaveBeenLastCalledWith(null);

    setSelected.mockClear();
    rerender({ focusTarget: null, branchRecords: records() });
    rerender({
      focusTarget: null,
      branchRecords: records("main", "feature", "other"),
    });
    expect(setSelected.mock.calls.filter(([id]) => id !== null)).toEqual([]);

    rerender({
      focusTarget: { revisionId: "o1", branchId: "other" },
      branchRecords: records("main", "feature", "other"),
    });
    expect(setSelected).toHaveBeenLastCalledWith("other");
    rerender({ focusTarget: null, branchRecords: records() });
    expect(setSelected).toHaveBeenLastCalledWith(null);

    expect(() => {
      const nullProps: IProps = {
        focusTarget: { revisionId: "f1", branchId: "feature" },
        branchRecords: initial,
      };
      const { rerender: rerenderNull } = renderHook(
        ({ focusTarget, branchRecords }: IProps) =>
          useFocusSelection(null, focusTarget, branchRecords),
        { initialProps: nullProps }
      );
      rerenderNull({ focusTarget: null, branchRecords: records() });
    }).not.toThrow();
  });

  it("a target whose branch is not in branchRecords selects nothing and is forgotten when the branch appears later", () => {
    const { controller, setSelected } = stubController();
    const initialProps: IProps = {
      focusTarget: { revisionId: "m1", branchId: "main" },
      branchRecords: records("main"),
    };
    const { rerender } = renderHook(
      ({ focusTarget, branchRecords }: IProps) =>
        useFocusSelection(controller, focusTarget, branchRecords),
      { initialProps }
    );
    expect(setSelected).toHaveBeenLastCalledWith("main");

    rerender({
      focusTarget: { revisionId: "x1", branchId: "X" },
      branchRecords: records("main"),
    });
    expect(setSelected).toHaveBeenLastCalledWith(null);

    rerender({ focusTarget: null, branchRecords: records("main") });
    expect(setSelected).toHaveBeenLastCalledWith(null);

    rerender({ focusTarget: null, branchRecords: records("main", "X") });
    expect(setSelected).toHaveBeenLastCalledWith(null);
    expect(setSelected.mock.calls.filter(([id]) => id === "X")).toEqual([]);
  });

  it("an unsatisfied target does not leak into a later target for another branch", () => {
    const { controller, setSelected } = stubController();
    const initialProps: IProps = {
      focusTarget: { revisionId: "x1", branchId: "X" },
      branchRecords: records("main"),
    };
    const { rerender } = renderHook(
      ({ focusTarget, branchRecords }: IProps) =>
        useFocusSelection(controller, focusTarget, branchRecords),
      { initialProps }
    );
    expect(setSelected).toHaveBeenLastCalledWith(null);

    rerender({
      focusTarget: { revisionId: "y1", branchId: "Y" },
      branchRecords: records("main", "Y"),
    });
    expect(setSelected).toHaveBeenLastCalledWith("Y");

    rerender({ focusTarget: null, branchRecords: records("main", "Y", "X") });
    expect(setSelected.mock.calls.filter(([id]) => id === "X")).toEqual([]);
    expect(setSelected).toHaveBeenLastCalledWith("Y");
  });
});
