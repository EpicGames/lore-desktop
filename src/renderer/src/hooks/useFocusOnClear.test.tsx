// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { SearchInput } from "@epicgames/eds-react";
import { fireEvent, render, screen } from "@testing-library/react";
import { useCallback, useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { useFocusOnClear } from "./useFocusOnClear";

function Search({ onClear }: { onClear: () => void }) {
  const [value, setValue] = useState("fort");
  const clear = useCallback(() => {
    onClear();
    setValue("");
  }, [onClear]);
  const { inputProps, handleClear } = useFocusOnClear(clear);

  return (
    <SearchInput
      label="search"
      clearLabel="clear"
      value={value}
      onChange={setValue}
      onClear={handleClear}
      inputProps={inputProps}
    />
  );
}

describe("useFocusOnClear", () => {
  it("clears and returns focus to the search input", () => {
    const onClear = vi.fn();
    render(<Search onClear={onClear} />);
    const clearButton = screen.getByRole("button", { name: "clear" });
    clearButton.focus();

    fireEvent.click(clearButton);

    const input = screen.getByPlaceholderText<HTMLInputElement>("search");
    expect(onClear).toHaveBeenCalledOnce();
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
  });
});
