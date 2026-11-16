// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useStore } from "react-redux";

import { DebugDumpButton } from "./DebugDumpButton";

import type { IDebugDump } from "./createDebugDump";

export interface IInternalDebugDumpButtonProps {
  onDumpLoaded?: (dump: IDebugDump) => void;
  position?: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  reuseLanes?: boolean;
}

export const InternalDebugDumpButton = ({
  onDumpLoaded,
  position = "bottom-right",
  reuseLanes = false,
}: IInternalDebugDumpButtonProps) => {
  const store = useStore();

  return (
    <DebugDumpButton
      store={store}
      onDumpLoaded={onDumpLoaded}
      position={position}
      reuseLanes={reuseLanes}
    />
  );
};
