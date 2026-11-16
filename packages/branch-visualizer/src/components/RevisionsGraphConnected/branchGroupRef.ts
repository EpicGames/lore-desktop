// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type {
  IBranchStateController,
  TBranchLayer,
} from "../../utils/graph/branchStateController";

export type TBranchGroupRef = (el: SVGGElement | null) => void;

const noopRef: TBranchGroupRef = () => {};

export const makeBranchGroupRef = (
  controller: IBranchStateController | null,
  branchId: string,
  layer: TBranchLayer
): TBranchGroupRef => {
  if (!controller) return noopRef;
  let registered: SVGGElement | null = null;
  return (el) => {
    if (registered && registered !== el) {
      controller.unregister(branchId, layer, registered);
      registered = null;
    }
    if (el && registered !== el) {
      controller.register(branchId, layer, el);
      registered = el;
    }
  };
};
