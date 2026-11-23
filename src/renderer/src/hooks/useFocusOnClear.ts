// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { useCallback, useMemo, useRef } from "react";

// EDS SearchInput's clear button unmounts on clear without refocusing the
// input, so focus falls to <body>.
export const useFocusOnClear = (onClear: () => void) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleClear = useCallback(() => {
    onClear();
    inputRef.current?.focus();
  }, [onClear]);

  const inputProps = useMemo(() => ({ ref: inputRef }), []);

  return { inputProps, handleClear };
};
