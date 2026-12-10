// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { createContext, useContext, useLayoutEffect } from "react";

import type { CustomItemComponentProps } from "virtua";

// virtua mounts rows in its own renders after measuring the viewport, so the
// parent cannot see from its data when the first row commits. A new context
// value re-runs every mounted row's effect, so a parent can ask for a fresh
// commit signal without remounting rows.
export const RowCommitContext = createContext<(() => void) | undefined>(
  undefined
);

// Renders what virtua's default "div" item does.
export function RowCommitItem({
  style,
  children,
  ref,
}: CustomItemComponentProps) {
  const onRowCommit = useContext(RowCommitContext);
  useLayoutEffect(() => {
    onRowCommit?.();
  }, [onRowCommit]);
  return (
    <div ref={ref} style={style}>
      {children}
    </div>
  );
}
