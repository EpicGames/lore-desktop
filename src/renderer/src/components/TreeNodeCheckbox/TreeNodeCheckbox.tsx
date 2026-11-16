// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { Checkbox } from "@epicgames/eds-react";

import type { ViewFilterCheckState } from "@renderer/utils/viewFilterSelection";

// Without this, a checkbox click also fires the row's own expand handler.
const noOpCallback = (e: React.MouseEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

export interface TreeNodeCheckboxProps {
  "aria-label": string;
  checked: ViewFilterCheckState;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

// EDS's Checkbox already renders "indeterminate" via Radix; this just shares
// the row-click guard and narrows onChange to a plain boolean.
export const TreeNodeCheckbox = ({
  "aria-label": ariaLabel,
  checked,
  onChange,
  disabled,
}: TreeNodeCheckboxProps) => (
  <Checkbox
    aria-label={ariaLabel}
    onClick={noOpCallback}
    onChange={(next) => onChange(next === true)}
    checked={checked}
    disabled={disabled}
  />
);
