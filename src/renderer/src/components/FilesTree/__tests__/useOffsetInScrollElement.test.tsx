// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, render } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useOffsetInScrollElement } from "../useOffsetInScrollElement";

// jsdom does no layout, so each element's top is set by hand, by test id.
let tops: Record<string, number> = {};
let observed: Element[] = [];
let notifyResize: () => void = () => undefined;
let rerenderHarness: () => void = () => undefined;

const originalRect = Element.prototype.getBoundingClientRect;
const originalResizeObserver = globalThis.ResizeObserver;

beforeEach(() => {
  tops = {};
  observed = [];
  Element.prototype.getBoundingClientRect = function () {
    const id = (this as HTMLElement).dataset.testid ?? "";
    return { top: tops[id] ?? 0 } as DOMRect;
  };
  globalThis.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      notifyResize = () => callback([], this as unknown as ResizeObserver);
    }
    observe(target: Element) {
      observed.push(target);
    }
    unobserve(): void {
      // Stub: observation is tracked in `observed` only.
    }
    disconnect() {
      observed = [];
    }
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  Element.prototype.getBoundingClientRect = originalRect;
  globalThis.ResizeObserver = originalResizeObserver;
});

const Harness = ({ onOffset }: { onOffset: (offset: number) => void }) => {
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  const [, setTick] = useState(0);
  rerenderHarness = () => setTick((t) => t + 1);
  const targetRef = useRef<HTMLDivElement>(null);
  onOffset(useOffsetInScrollElement(targetRef, scrollElement));
  return (
    <div data-testid="scroll" ref={setScrollElement}>
      <div data-testid="header" />
      <div data-testid="wrapper">
        <div data-testid="label" />
        <div data-testid="target" ref={targetRef} />
      </div>
    </div>
  );
};

const setup = () => {
  let offset = -1;
  const utils = render(<Harness onOffset={(o) => (offset = o)} />);
  return { ...utils, getOffset: () => offset };
};

describe("useOffsetInScrollElement", () => {
  it("measures the target's offset once the scroll element attaches", () => {
    tops = { scroll: 100, target: 140 };

    const { getOffset } = setup();

    expect(getOffset()).toBe(40);
  });

  it("observes every element above the target inside the scroll element", () => {
    const { getByTestId } = setup();

    expect(observed).toEqual([getByTestId("label"), getByTestId("header")]);
  });

  it("re-measures when content above resizes without a re-render", () => {
    const { getOffset } = setup();
    tops.target = 40;
    act(() => notifyResize());

    expect(getOffset()).toBe(40);
  });

  it("re-measures on a re-render that moved the target", () => {
    const { getOffset } = setup();
    tops.target = 64;
    act(() => rerenderHarness());

    expect(getOffset()).toBe(64);
  });

  it("includes the scroll element's scroll position", () => {
    const { getByTestId, getOffset } = setup();
    getByTestId("scroll").scrollTop = 200;
    tops.target = -160;
    act(() => notifyResize());

    expect(getOffset()).toBe(40);
  });
});
