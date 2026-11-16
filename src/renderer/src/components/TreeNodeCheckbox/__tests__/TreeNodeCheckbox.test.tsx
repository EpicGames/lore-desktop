// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TreeNodeCheckbox } from "../TreeNodeCheckbox";

describe("TreeNodeCheckbox", () => {
  it("renders checked", () => {
    render(
      <TreeNodeCheckbox aria-label="Engine" checked={true} onChange={vi.fn()} />
    );
    expect(
      screen
        .getByRole("checkbox", { name: "Engine" })
        .getAttribute("aria-checked")
    ).toBe("true");
  });

  it("renders unchecked", () => {
    render(
      <TreeNodeCheckbox
        aria-label="Engine"
        checked={false}
        onChange={vi.fn()}
      />
    );
    expect(
      screen
        .getByRole("checkbox", { name: "Engine" })
        .getAttribute("aria-checked")
    ).toBe("false");
  });

  it("renders indeterminate", () => {
    render(
      <TreeNodeCheckbox
        aria-label="Engine"
        checked="indeterminate"
        onChange={vi.fn()}
      />
    );
    expect(
      screen
        .getByRole("checkbox", { name: "Engine" })
        .getAttribute("aria-checked")
    ).toBe("mixed");
  });

  it("calls onChange with a plain boolean on click", () => {
    const onChange = vi.fn();
    render(
      <TreeNodeCheckbox
        aria-label="Engine"
        checked={false}
        onChange={onChange}
      />
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Engine" }));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("stops the click from reaching a wrapping row's own click handler", () => {
    const onRowClick = vi.fn();
    render(
      <div onClick={onRowClick}>
        <TreeNodeCheckbox
          aria-label="Engine"
          checked={false}
          onChange={vi.fn()}
        />
      </div>
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "Engine" }));
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it("respects disabled", () => {
    render(
      <TreeNodeCheckbox
        aria-label="Engine"
        checked={false}
        onChange={vi.fn()}
        disabled
      />
    );
    expect(
      screen.getByRole("checkbox", { name: "Engine" }).hasAttribute("disabled")
    ).toBe(true);
  });
});
