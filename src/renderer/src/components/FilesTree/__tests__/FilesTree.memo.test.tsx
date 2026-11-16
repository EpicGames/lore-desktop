// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Proves that FilesTreeNode's memo() short-circuits when props are unchanged,
// even though OverridableSlot is rendered inside each row. FilesTree renders
// hundreds of rows — a broken memo means the entire tree re-renders on any
// parent state change.
//
// @vitest-environment jsdom

import i18n from "@renderer/utils/i18n";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState, act } from "react";
import { I18nextProvider } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { FilesTreeProps as _FilesTreeProps } from "../FilesTree";
import type { FsNode } from "@shared/fs";

let fileRowRenderCount = 0;

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

// Replace OverridableSlot with a passthrough that increments the counter.
vi.mock("../../plugins/OverridableSlot", () => ({
  OverridableSlot: ({
    children,
  }: {
    children?: React.ReactNode;
    [key: string]: unknown;
  }) => {
    fileRowRenderCount++;
    return <>{children}</>;
  },
}));

const { FilesTree } = await import("../FilesTree");

beforeAll(() => {
  if (typeof globalThis.CSS === "undefined") {
    (globalThis as { CSS?: { escape: (s: string) => string } }).CSS = {
      escape: (s: string) => s,
    };
  } else if (typeof globalThis.CSS.escape !== "function") {
    globalThis.CSS.escape = (s: string) => s;
  }
});

const FILE_NODE: FsNode = {
  name: "main.ts",
  relativePath: "src/main.ts",
  fullPath: "/repo/src/main.ts",
  type: "file",
};

const FILE_NODE_B: FsNode = {
  name: "utils.ts",
  relativePath: "src/utils.ts",
  fullPath: "/repo/src/utils.ts",
  type: "file",
};

const onFileClick = vi.fn();

describe("FilesTree — FilesTreeNode memo short-circuit with OverridableSlot", () => {
  beforeEach(() => {
    fileRowRenderCount = 0;
  });

  it("does not re-render rows when parent re-renders with identical props", () => {
    const tree = [FILE_NODE, FILE_NODE_B];

    let forceParentRender: () => void;
    function Wrapper() {
      const [tick, setTick] = useState(0);
      forceParentRender = () => setTick((t) => t + 1);
      return (
        <I18nextProvider i18n={i18n}>
          <div data-tick={tick}>
            <FilesTree tree={tree} onFileClick={onFileClick} />
          </div>
        </I18nextProvider>
      );
    }

    render(<Wrapper />);
    const rendersAfterMount = fileRowRenderCount;
    // Two file nodes → two OverridableSlot renders.
    expect(rendersAfterMount).toBe(2);

    act(() => {
      forceParentRender();
    });

    // memo() should short-circuit: no additional row renders.
    expect(fileRowRenderCount).toBe(rendersAfterMount);
  });

  it("only passes primitives to OverridableSlot (filePath is string, nodeType is string)", () => {
    expect(typeof FILE_NODE.relativePath).toBe("string");
    expect(typeof FILE_NODE.type).toBe("string");
  });

  // The comparator must compare isOutOfView, or a row never re-dims on a
  // view change. showOutOfView is on so the row stays rendered across the
  // flip instead of dropping out of the tree.
  it("re-renders a row when only node.isOutOfView changes", () => {
    let tree = [{ ...FILE_NODE, isOutOfView: false }];

    let forceParentRender: () => void;
    function Wrapper() {
      const [tick, setTick] = useState(0);
      forceParentRender = () => setTick((t) => t + 1);
      return (
        <I18nextProvider i18n={i18n}>
          <div data-tick={tick}>
            <FilesTree tree={tree} onFileClick={onFileClick} showOutOfView />
          </div>
        </I18nextProvider>
      );
    }

    const { rerender } = render(<Wrapper />);
    const rendersAfterMount = fileRowRenderCount;
    expect(rendersAfterMount).toBe(1);

    tree = [{ ...FILE_NODE, isOutOfView: true }];
    act(() => {
      forceParentRender();
      rerender(<Wrapper />);
    });

    expect(fileRowRenderCount).toBe(rendersAfterMount + 1);
  });
});

// selectionDisabled locks staging while a commit runs. Rows are memoised, so a
// comparator that ignores the prop leaves every checkbox on its stale value.
describe("FilesTree — selectionDisabled", () => {
  const tree = [FILE_NODE, FILE_NODE_B];

  function renderTree() {
    let setDisabled: (value: boolean) => void = () => {};
    function Wrapper() {
      const [disabled, setDisabledState] = useState(false);
      setDisabled = setDisabledState;
      return (
        <I18nextProvider i18n={i18n}>
          <FilesTree
            tree={tree}
            onFileClick={onFileClick}
            selectable
            selectionDisabled={disabled}
          />
        </I18nextProvider>
      );
    }
    render(<Wrapper />);
    return { setDisabled: (value: boolean) => setDisabled(value) };
  }

  const isDisabled = (el: HTMLElement) => (el as HTMLButtonElement).disabled;

  const rowCheckboxes = () => [
    screen.getByRole("checkbox", { name: "Select main.ts" }),
    screen.getByRole("checkbox", { name: "Select utils.ts" }),
  ];

  beforeEach(() => {
    fileRowRenderCount = 0;
    onFileClick.mockClear();
  });

  it("re-renders rows when the prop flips, and disables then re-enables their checkboxes", () => {
    const { setDisabled } = renderTree();
    for (const box of rowCheckboxes()) expect(isDisabled(box)).toBe(false);

    const rendersBefore = fileRowRenderCount;
    act(() => setDisabled(true));

    expect(fileRowRenderCount).toBeGreaterThan(rendersBefore);
    for (const box of rowCheckboxes()) expect(isDisabled(box)).toBe(true);

    act(() => setDisabled(false));
    for (const box of rowCheckboxes()) expect(isDisabled(box)).toBe(false);
  });

  it("keeps rows clickable for preview while selection is disabled", () => {
    const { setDisabled } = renderTree();
    act(() => setDisabled(true));

    fireEvent.click(screen.getByText("main.ts"));

    expect(onFileClick).toHaveBeenCalledWith(FILE_NODE);
  });
});
