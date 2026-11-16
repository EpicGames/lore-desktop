// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import type { JSX } from "react";

// EDS has no clock-rewind glyph — ArrowRotateLeftIcon is a plain circular
// arrow, which is the icon half of the popover's chrome regression.
export function RewindIcon({
  color = "currentColor",
}: {
  readonly color?: string;
}): JSX.Element {
  return (
    <svg
      viewBox="0 0 14 13"
      width={14}
      height={13}
      fill={color}
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M7.44727 0C10.9638 0.000257948 13.8145 2.85155 13.8145 6.36816C13.8142 9.88456 10.9637 12.7351 7.44727 12.7354C4.89441 12.7352 2.69378 11.2324 1.67883 9.06349C1.45847 8.59258 1.83409 8.09375 2.35401 8.09375C2.67997 8.09375 2.96661 8.29832 3.11553 8.58826C3.92269 10.1598 5.55912 11.2352 7.44727 11.2354C10.1352 11.2351 12.3142 9.05614 12.3145 6.36816C12.3145 3.67997 10.1354 1.50026 7.44727 1.5C5.55896 1.50011 3.92256 2.57606 3.1155 4.14796C2.9666 4.43796 2.67993 4.64258 2.35393 4.64258C1.83403 4.64258 1.45841 4.1438 1.6787 3.67287C2.69349 1.50349 4.89418 0.000118611 7.44727 0Z"
        fill={color}
      />
      <path
        d="M0.75 2.604L1.89723 5.13634L4.47081 4.21265"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M7.11475 4.26611L7.11475 7.00133"
        stroke={color}
        strokeLinecap="round"
      />
      <path d="M7.11475 7.00195H9.27316" stroke={color} strokeLinecap="round" />
    </svg>
  );
}
