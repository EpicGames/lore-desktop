// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Integration tests for OverridableSlot — verifies brand-based lazy loader
// discrimination, zero-arity component rendering, error containment, and
// rejection of unrecognised contribution values.

import { defineJsComponent, lazySlot } from "@lore-vcs/desktop-plugins-sdk";
import {
  __resetContributionRegistryForTests,
  contributionRegistry,
} from "@renderer/plugins/contributionRegistry";
import {
  __resetPluginBridgeRegistryForTests,
  registerPluginBridge,
} from "@renderer/plugins/pluginBridgeRegistry";
import {
  __resetPluginDataStoreRegistryForTests,
  registerPluginDataStore,
} from "@renderer/plugins/pluginDataStoreRegistry";
import { act, render, screen, waitFor } from "@testing-library/react";
import { Component as ReactComponent, forwardRef, lazy, memo } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OverridableSlot, slotPropsSignature } from "../OverridableSlot";

import type {
  BranchRowSlotProps,
  PluginBridge,
  PluginContract,
} from "@lore-vcs/desktop-plugins-sdk";
import type { PerPluginDataStore } from "@renderer/plugins/pluginDataStoreAdapter";

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

beforeEach(() => {
  __resetContributionRegistryForTests();
  __resetPluginBridgeRegistryForTests();
  __resetPluginDataStoreRegistryForTests();
});

afterEach(() => {
  __resetContributionRegistryForTests();
  __resetPluginBridgeRegistryForTests();
  __resetPluginDataStoreRegistryForTests();
  vi.restoreAllMocks();
});

// Flush microtask-coalesced registry notifications + React batched updates.
async function flushAsync(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

// ---------------------------------------------------------------------------
// 1. Zero-arity component regression — must render as a component, not a loader
// ---------------------------------------------------------------------------

describe("OverridableSlot — zero-arity component regression", () => {
  it("renders a zero-arity component as a component, not as a lazy loader", async () => {
    // This is the exact pattern that broke before the fix: a zero-arity
    // function on an empty-props tag was misdetected as a lazy loader by
    // the arity check (component.length === 0).
    const ZeroArityChip = () => <span data-testid="chip">StarredChip</span>;

    contributionRegistry.provide("toolbar.right", {
      pluginId: "@test/chip",
      component: ZeroArityChip,
      mode: "append",
    });

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    // The component should render directly — not be wrapped in React.lazy
    // which would try to await it as a module loader.
    await waitFor(() => {
      expect(screen.getByTestId("chip").textContent).toBe("StarredChip");
    });
    expect(screen.getByTestId("host")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// 2. Branded lazy loader resolves and renders
// ---------------------------------------------------------------------------

describe("OverridableSlot — branded lazy loader", () => {
  it("resolves a branded lazy loader and renders the loaded component", async () => {
    const LoadedComponent = () => <span data-testid="lazy-loaded">Loaded</span>;

    const branded = lazySlot(() =>
      Promise.resolve({ default: LoadedComponent })
    );

    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/lazy",
      component: branded,
      mode: "append",
    });

    render(
      <OverridableSlot tag="toolbar.main">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    await waitFor(() => {
      expect(screen.getByTestId("lazy-loaded").textContent).toBe("Loaded");
    });
    expect(screen.getByTestId("host")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// 2b. Branded lazy loader resolving a JsComponent
//
// A lazySlot() module may default-export a defineJsComponent() factory as
// well as a React component. The shared jsComponentAdapter is what routes the
// resolved factory through HtmlMountAdapter instead of handing a branded
// object to React.
// ---------------------------------------------------------------------------

describe("OverridableSlot — branded lazy loader resolving a JsComponent", () => {
  it("mounts the resolved JsComponent through HtmlMountAdapter and passes it the row props", async () => {
    const seenProps: unknown[] = [];
    const branded = defineJsComponent<BranchRowSlotProps, PluginContract>(
      (el, props, _ctx) => {
        seenProps.push(props);
        const node = document.createElement("span");
        node.setAttribute("data-testid", "lazy-js-chip");
        node.textContent = props.branchName;
        el.appendChild(node);
        return {
          update(next) {
            node.textContent = next.branchName;
          },
        };
      }
    );
    const loaderSpy = vi.fn(async () => ({ default: branded }));

    contributionRegistry.provide("branch-row.actions", {
      pluginId: "@test/lazy-js",
      component: lazySlot(loaderSpy),
      mode: "append",
    });

    render(
      <OverridableSlot tag="branch-row.actions" branchName="feature/test">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    await waitFor(() => {
      expect(screen.getByTestId("lazy-js-chip").textContent).toBe(
        "feature/test"
      );
    });
    expect(loaderSpy).toHaveBeenCalledTimes(1);
    expect(seenProps).toHaveLength(1);
    expect(screen.getByTestId("host")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// 3. Branded lazy loader that rejects is contained by PluginErrorBoundary
// ---------------------------------------------------------------------------

describe("OverridableSlot — lazy loader rejection containment", () => {
  it("contains a rejecting lazy loader via PluginErrorBoundary without removing siblings or host default", async () => {
    const branded = lazySlot(() =>
      Promise.reject(new Error("chunk load failed"))
    );

    const GoodComponent = () => <span data-testid="good-sibling">Good</span>;

    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/bad-lazy",
      component: branded,
      mode: "append",
    });

    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/good",
      component: GoodComponent,
      mode: "append",
    });

    // Suppress console.error from React error boundary internals.
    vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <OverridableSlot tag="toolbar.main">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    // Host default and good sibling must survive.
    await waitFor(() => {
      expect(screen.getByTestId("host")).toBeTruthy();
      expect(screen.getByTestId("good-sibling")).toBeTruthy();
    });

    // The failed contribution should show the error boundary fallback.
    expect(screen.getByText("[Plugin failed]")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// 4. Unrecognised value is skipped (defence in depth)
// ---------------------------------------------------------------------------

describe("OverridableSlot — unrecognised contribution value", () => {
  it("skips a contribution whose component is neither a function nor a branded loader", async () => {
    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/bogus",
      // An object that is not a function and not a branded lazy slot.
      component: { notAComponent: true },
      mode: "append",
    });

    render(
      <OverridableSlot tag="toolbar.main">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    // Host default must survive; no crash.
    expect(screen.getByTestId("host")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// 5. Zero-DOM-change guarantee — no contributions = children untouched
// ---------------------------------------------------------------------------

describe("OverridableSlot — zero-DOM-change guarantee", () => {
  it("returns children directly when there are no contributions", () => {
    const { container } = render(
      <OverridableSlot tag="toolbar.main">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    expect(screen.getByTestId("host")).toBeTruthy();
    // No wrapper elements — the span is a direct child of the container.
    expect(container.firstChild).toBe(screen.getByTestId("host"));
  });
});

// ---------------------------------------------------------------------------
// 6. Slot contribution with usePluginData renders while plugin is dormant
// ---------------------------------------------------------------------------

// Import from source so we share the same context instances as the host.
const { createPluginDataHook } =
  await import("../../../../../../packages/plugin-sdk/src/react/usePluginData");

const NOT_EXPOSED: Readonly<{ exposed: false; value: undefined }> =
  Object.freeze({ exposed: false, value: undefined });

// Mirrors the real registry's referential stability contract: get() returns
// the same object until the value changes, so useSyncExternalStore doesn't
// see spurious snapshot changes.
function makeStubStore(): PerPluginDataStore & {
  __expose(key: string, value: unknown): void;
} {
  const entries: Record<
    string,
    {
      exposed: boolean;
      value: unknown;
      cachedResult: { exposed: boolean; value: unknown };
      subs: Array<() => void>;
    }
  > = Object.create(null);
  return {
    get(_pluginId: string, key: string) {
      const e = entries[key];
      return e ? e.cachedResult : NOT_EXPOSED;
    },
    subscribe(_pluginId: string, key: string, cb: () => void) {
      let entry = entries[key];
      if (!entry) {
        entry = {
          exposed: false,
          value: undefined,
          cachedResult: NOT_EXPOSED as { exposed: boolean; value: unknown },
          subs: [],
        };
        entries[key] = entry;
      }
      entry.subs.push(cb);
      return () => {
        const idx = entry.subs.indexOf(cb);
        if (idx >= 0) entry.subs.splice(idx, 1);
      };
    },
    set(_pluginId: string, key: string, value: unknown) {
      const entry = entries[key];
      if (entry) {
        entry.value = value;
        entry.cachedResult = { exposed: true, value };
        for (const cb of [...entry.subs]) cb();
      }
    },
    trackHandle() {
      /* stub */
    },
    handleDataSubNext() {
      /* stub */
    },
    handleDataSubEnd() {
      /* stub */
    },
    getAsync(_pluginId: string, key: string) {
      const e = entries[key];
      return Promise.resolve(e && e.exposed ? e.cachedResult : NOT_EXPOSED);
    },
    handleDataNext() {
      /* stub */
    },
    handleDataError() {
      /* stub */
    },
    onKeyEnd() {
      // eslint-disable-next-line @typescript-eslint/no-empty-function
      return { dispose() {} };
    },
    dispose() {
      /* stub */
    },
    __expose(key: string, value: unknown) {
      let entry = entries[key];
      if (!entry) {
        entry = {
          exposed: true,
          value,
          cachedResult: { exposed: true, value },
          subs: [],
        };
        entries[key] = entry;
      } else {
        entry.exposed = true;
        entry.value = value;
        entry.cachedResult = { exposed: true, value };
      }
      for (const cb of [...entry.subs]) cb();
    },
  };
}

function makeBridgeStub(pluginId: string): PluginBridge {
  return {
    pluginId,
    log: vi.fn(),
    commands: {
      register: vi.fn(() => ({ dispose: vi.fn() })),
      execute: vi.fn(async () => null),
    },
    events: {
      on: vi.fn(() => ({ dispose: vi.fn() })),
    },
    contributions: {
      statusBar: {
        add: vi.fn(() => ({ dispose: vi.fn() })),
        update: vi.fn(),
        remove: vi.fn(),
      },
    },
    data: {
      get: vi.fn(async () => null),
      on: vi.fn(() => ({ dispose: vi.fn() })),
    },
    dispose: vi.fn(),
  } as unknown as PluginBridge;
}

describe("OverridableSlot — dormant plugin data", () => {
  it("a slot contribution using usePluginData renders without [Plugin failed] while dormant", async () => {
    const pluginId = "@test/data-chip";
    const usePluginData = createPluginDataHook();

    function DataChip() {
      const [value] = usePluginData("status");
      return (
        <span data-testid="data-chip">
          {value === undefined ? "loading" : String(value)}
        </span>
      );
    }

    // No bridge or store registered — plugin is dormant.
    contributionRegistry.provide("toolbar.right", {
      pluginId,
      component: DataChip,
      mode: "append",
    });

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    // Should show the dormant state, not [Plugin failed].
    expect(screen.getByTestId("data-chip").textContent).toBe("loading");
    expect(screen.queryByText("[Plugin failed]")).toBeNull();
    expect(screen.getByTestId("host")).toBeTruthy();
  });

  it("starts showing real data once the plugin activates, without a remount", async () => {
    const pluginId = "@test/data-chip";
    const usePluginData = createPluginDataHook();

    let renderCount = 0;
    function DataChip() {
      renderCount++;
      const [value] = usePluginData("status");
      return (
        <span data-testid="data-chip">
          {value === undefined ? "loading" : String(value)}
        </span>
      );
    }

    contributionRegistry.provide("toolbar.right", {
      pluginId,
      component: DataChip,
      mode: "append",
    });

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();
    expect(screen.getByTestId("data-chip").textContent).toBe("loading");
    const rendersBeforeActivation = renderCount;

    // Simulate activation: register bridge and store.
    const store = makeStubStore();
    store.__expose("status", "online");

    act(() => {
      registerPluginBridge(pluginId, makeBridgeStub(pluginId));
      registerPluginDataStore(pluginId, store);
    });

    await flushAsync();

    // Should now show real data — re-rendered, not remounted.
    expect(screen.getByTestId("data-chip").textContent).toBe("online");
    expect(renderCount).toBeGreaterThan(rendersBeforeActivation);
  });

  it("a contribution that genuinely throws still shows [Plugin failed]", async () => {
    const pluginId = "@test/boom";

    function BoomChip(): JSX.Element {
      throw new Error("unconditional boom");
    }

    const GoodChip = () => <span data-testid="good">ok</span>;

    contributionRegistry.provide("toolbar.right", {
      pluginId,
      component: BoomChip,
      mode: "append",
    });

    contributionRegistry.provide("toolbar.right", {
      pluginId: "@test/good",
      component: GoodChip,
      mode: "append",
    });

    vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    // The throwing contribution shows the fallback.
    expect(screen.getByText("[Plugin failed]")).toBeTruthy();
    // Siblings and host are unaffected.
    expect(screen.getByTestId("good")).toBeTruthy();
    expect(screen.getByTestId("host")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// 7. PluginErrorBoundary reset behaviour
// ---------------------------------------------------------------------------

describe("OverridableSlot — error boundary reset", () => {
  it("resets when bridge/store transitions from absent to present", async () => {
    const pluginId = "@test/reset-chip";

    // A contribution that throws only when bridge context is null.
    // After activation it renders normally.
    const { useBridge } =
      await import("@lore-vcs/desktop-plugins-sdk/internal");

    function BridgeDependentChip() {
      const bridge = useBridge();
      return <span data-testid="bridge-chip">{bridge.pluginId}</span>;
    }

    contributionRegistry.provide("toolbar.right", {
      pluginId,
      component: BridgeDependentChip,
      mode: "append",
    });

    vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    // Initially fails because bridge is null.
    expect(screen.getByText("[Plugin failed]")).toBeTruthy();

    // Simulate activation.
    act(() => {
      registerPluginBridge(pluginId, makeBridgeStub(pluginId));
      registerPluginDataStore(pluginId, makeStubStore());
    });

    await flushAsync();

    // Boundary should have reset — contribution now renders.
    await waitFor(() => {
      expect(screen.getByTestId("bridge-chip").textContent).toBe(pluginId);
    });
    expect(screen.queryByText("[Plugin failed]")).toBeNull();
  });

  it("an unconditionally-throwing contribution does not loop — settles on fallback", async () => {
    const pluginId = "@test/always-boom";
    let throwCount = 0;

    function AlwaysBoom(): JSX.Element {
      throwCount++;
      throw new Error("always");
    }

    contributionRegistry.provide("toolbar.right", {
      pluginId,
      component: AlwaysBoom,
      mode: "append",
    });

    vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    expect(screen.getByText("[Plugin failed]")).toBeTruthy();
    const throwsAfterFirstRender = throwCount;

    // Simulate activation — resetKey changes, boundary retries.
    act(() => {
      registerPluginBridge(pluginId, makeBridgeStub(pluginId));
      registerPluginDataStore(pluginId, makeStubStore());
    });

    await flushAsync();

    // It threw again on retry, but settled on the fallback — no infinite loop.
    expect(throwCount).toBeGreaterThan(throwsAfterFirstRender);
    expect(screen.getByText("[Plugin failed]")).toBeTruthy();
    // Confirm it didn't loop excessively (at most 2 extra throws: one for
    // the retry render, one for React's re-render attempt).
    expect(throwCount).toBeLessThanOrEqual(throwsAfterFirstRender + 3);
  });
});

// ---------------------------------------------------------------------------
// 8. Renders before the backend activates (structural no-remount)
// ---------------------------------------------------------------------------

describe("OverridableSlot — structural no-remount", () => {
  it("a hook-free contribution renders its content while plugin is dormant", async () => {
    const pluginId = "@test/hookfree";

    // No hooks, no SDK calls — just renders JSX.
    function SimpleChip() {
      return <span data-testid="simple-chip">Hello from dormant</span>;
    }

    // No bridge or store registered — plugin is dormant.
    contributionRegistry.provide("toolbar.right", {
      pluginId,
      component: SimpleChip,
      mode: "append",
    });

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    expect(screen.getByTestId("simple-chip").textContent).toBe(
      "Hello from dormant"
    );
    expect(screen.queryByText("[Plugin failed]")).toBeNull();
    expect(screen.getByTestId("host")).toBeTruthy();
  });

  it("proves no remount via DOM node identity when plugin activates", async () => {
    const pluginId = "@test/identity-chip";
    const usePluginData = createPluginDataHook();

    // The component writes to a ref on mount. If remounted, the ref would
    // be a different DOM node. We capture the DOM element before and after
    // activation and assert identity.
    function IdentityChip() {
      const [value] = usePluginData("counter");
      return (
        <span data-testid="identity-chip">
          {value === undefined ? "dormant" : String(value)}
        </span>
      );
    }

    contributionRegistry.provide("toolbar.right", {
      pluginId,
      component: IdentityChip,
      mode: "append",
    });

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();
    expect(screen.getByTestId("identity-chip").textContent).toBe("dormant");

    // Capture the DOM node reference before activation.
    const nodeBefore = screen.getByTestId("identity-chip");

    // Simulate activation.
    const store = makeStubStore();
    store.__expose("counter", 42);

    act(() => {
      registerPluginBridge(pluginId, makeBridgeStub(pluginId));
      registerPluginDataStore(pluginId, store);
    });

    await flushAsync();

    // The text updated — proving the component re-rendered.
    expect(screen.getByTestId("identity-chip").textContent).toBe("42");

    // The DOM node is the SAME reference — proving no remount occurred.
    // A remount would destroy the old span and create a new one.
    const nodeAfter = screen.getByTestId("identity-chip");
    expect(nodeAfter).toBe(nodeBefore);
  });
});

// ---------------------------------------------------------------------------
// 9. Mode composition
// ---------------------------------------------------------------------------

describe("OverridableSlot — mode composition", () => {
  it("prepend renders before children, append after", async () => {
    const Prepend = () => <span data-testid="prepend">P</span>;
    const Append = () => <span data-testid="append">A</span>;

    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/prepend",
      component: Prepend,
      mode: "prepend",
    });

    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/append",
      component: Append,
      mode: "append",
    });

    const { container } = render(
      <OverridableSlot tag="toolbar.main">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    // Structural assertion: prepend → host → append in DOM order.
    const allSpans = container.querySelectorAll("span[data-testid]");
    const order = Array.from(allSpans).map((el) =>
      el.getAttribute("data-testid")
    );
    expect(order).toEqual(["prepend", "host", "append"]);
  });

  it("ordering within a mode follows the registry's deterministic order", async () => {
    // Registry sorts by order ascending, then pluginId lexicographic.
    // Provide in reverse order to prove sorting, not insertion order.
    const ChipC = () => <span data-testid="chip-c">C</span>;
    const ChipA = () => <span data-testid="chip-a">A</span>;
    const ChipB = () => <span data-testid="chip-b">B</span>;

    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/c-plugin",
      component: ChipC,
      mode: "append",
      order: 2,
    });

    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/a-plugin",
      component: ChipA,
      mode: "append",
      order: 0,
    });

    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/b-plugin",
      component: ChipB,
      mode: "append",
      order: 1,
    });

    const { container } = render(
      <OverridableSlot tag="toolbar.main">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    // After host: order 0 (a-plugin), order 1 (b-plugin), order 2 (c-plugin).
    const appended = container.querySelectorAll("span[data-testid^='chip-']");
    const order = Array.from(appended).map((el) =>
      el.getAttribute("data-testid")
    );
    expect(order).toEqual(["chip-a", "chip-b", "chip-c"]);
  });

  it("same order value sorts by pluginId lexicographic", async () => {
    // All same order — should sort by pluginId.
    const ChipZ = () => <span data-testid="chip-z">Z</span>;
    const ChipM = () => <span data-testid="chip-m">M</span>;
    const ChipA = () => <span data-testid="chip-a">A</span>;

    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/z-plugin",
      component: ChipZ,
      mode: "append",
    });

    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/m-plugin",
      component: ChipM,
      mode: "append",
    });

    contributionRegistry.provide("toolbar.main", {
      pluginId: "@test/a-plugin",
      component: ChipA,
      mode: "append",
    });

    const { container } = render(
      <OverridableSlot tag="toolbar.main">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    const appended = container.querySelectorAll("span[data-testid^='chip-']");
    const order = Array.from(appended).map((el) =>
      el.getAttribute("data-testid")
    );
    // Lexicographic: @test/a-plugin < @test/m-plugin < @test/z-plugin.
    expect(order).toEqual(["chip-a", "chip-m", "chip-z"]);
  });
});

// ---------------------------------------------------------------------------
// 10. Multi-plugin ordering — stable across teardown/remount
// ---------------------------------------------------------------------------

describe("OverridableSlot — multi-plugin ordering stability", () => {
  it("two plugins on one tag render in the registry's stable order", async () => {
    const ChipAlpha = () => <span data-testid="alpha">alpha</span>;
    const ChipBeta = () => <span data-testid="beta">beta</span>;

    contributionRegistry.provide("toolbar.right", {
      pluginId: "@test/beta",
      component: ChipBeta,
      mode: "append",
    });

    contributionRegistry.provide("toolbar.right", {
      pluginId: "@test/alpha",
      component: ChipAlpha,
      mode: "append",
    });

    const { container } = render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    // @test/alpha < @test/beta lexicographically.
    const chips = container.querySelectorAll(
      "span[data-testid='alpha'], span[data-testid='beta']"
    );
    const order = Array.from(chips).map((el) => el.getAttribute("data-testid"));
    expect(order).toEqual(["alpha", "beta"]);
  });

  it("order is the same across a teardown/remount cycle", async () => {
    const ChipAlpha = () => <span data-testid="alpha">alpha</span>;
    const ChipBeta = () => <span data-testid="beta">beta</span>;

    contributionRegistry.provide("toolbar.right", {
      pluginId: "@test/beta",
      component: ChipBeta,
      mode: "append",
    });

    contributionRegistry.provide("toolbar.right", {
      pluginId: "@test/alpha",
      component: ChipAlpha,
      mode: "append",
    });

    function TestHarness({ mounted }: { readonly mounted: boolean }) {
      if (!mounted) return null;
      return (
        <OverridableSlot tag="toolbar.right">
          <span data-testid="host">Host</span>
        </OverridableSlot>
      );
    }

    const { container, rerender } = render(<TestHarness mounted={true} />);
    await flushAsync();

    const getOrder = () => {
      const chips = container.querySelectorAll(
        "span[data-testid='alpha'], span[data-testid='beta']"
      );
      return Array.from(chips).map((el) => el.getAttribute("data-testid"));
    };

    const orderBefore = getOrder();
    expect(orderBefore).toEqual(["alpha", "beta"]);

    // Teardown.
    rerender(<TestHarness mounted={false} />);
    await flushAsync();

    // Remount.
    rerender(<TestHarness mounted={true} />);
    await flushAsync();

    const orderAfter = getOrder();
    expect(orderAfter).toEqual(orderBefore);
  });
});

// ---------------------------------------------------------------------------
// 11. Zero-DOM-change — structural proof (no Fragment, no context providers)
// ---------------------------------------------------------------------------

describe("OverridableSlot — zero-DOM-change structural proof", () => {
  it("with no contributions, renders children with no wrapper, no Fragment, no providers", () => {
    const { container } = render(
      <OverridableSlot tag="toolbar.main">
        <div data-testid="host-div">
          <span>child</span>
        </div>
      </OverridableSlot>
    );

    // The host div is the ONLY child of the container — no wrappers.
    expect(container.childNodes.length).toBe(1);
    expect(container.firstChild).toBe(screen.getByTestId("host-div"));

    // No extra DOM nodes injected by context providers or fragments.
    // A Fragment would still produce a single child, but context providers
    // would add nothing to the DOM. The real proof is that the container
    // has exactly one child and it IS the host element.
    expect(container.innerHTML).toBe(
      '<div data-testid="host-div"><span>child</span></div>'
    );
  });

  it("with no contributions, multiple children render as direct children (no wrapping fragment)", () => {
    const { container } = render(
      <OverridableSlot tag="toolbar.main">
        <span data-testid="a">A</span>
        <span data-testid="b">B</span>
      </OverridableSlot>
    );

    // React renders children as-is. With multiple children, they become
    // direct children of the container (no wrapper div or fragment node).
    expect(container.childNodes.length).toBe(2);
    expect(container.childNodes[0]).toBe(screen.getByTestId("a"));
    expect(container.childNodes[1]).toBe(screen.getByTestId("b"));
  });
});

// ---------------------------------------------------------------------------
// 12. Exotic component acceptance — memo, forwardRef, lazy, class
//
// The visible proof of the brands-only change: components wrapped in
// memo(), forwardRef(), or lazy() — which return objects, not functions —
// are accepted by the residual arm and render their output into the DOM.
// The old typeof === "function" guard rejected them silently.
// ---------------------------------------------------------------------------

describe("OverridableSlot — exotic component acceptance (headline regression)", () => {
  it("memo(Chip) provided to a chrome tag renders its output into the DOM", async () => {
    const Chip = () => <span data-testid="memo-chip">StarredChip</span>;
    const MemoChip = memo(Chip);

    contributionRegistry.provide("toolbar.right", {
      pluginId: "@test/memo-chip",
      component: MemoChip,
      mode: "append",
    });

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    await waitFor(() => {
      expect(screen.getByTestId("memo-chip").textContent).toBe("StarredChip");
    });
    expect(screen.getByTestId("host")).toBeTruthy();
  });

  it("forwardRef(...) provided to a chrome tag renders its output into the DOM", async () => {
    const FwdChip = forwardRef<HTMLSpanElement>((_props, ref) => (
      <span data-testid="fwd-chip" ref={ref}>
        ForwardedChip
      </span>
    ));

    contributionRegistry.provide("toolbar.right", {
      pluginId: "@test/fwd-chip",
      component: FwdChip,
      mode: "append",
    });

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    await waitFor(() => {
      expect(screen.getByTestId("fwd-chip").textContent).toBe("ForwardedChip");
    });
    expect(screen.getByTestId("host")).toBeTruthy();
  });

  it("React.lazy(...) provided to a chrome tag renders (Suspense already wraps contributions)", async () => {
    const Chip = () => <span data-testid="lazy-chip">LazyChip</span>;
    const LazyChip = lazy(async () => ({ default: Chip }));

    contributionRegistry.provide("toolbar.right", {
      pluginId: "@test/lazy-chip",
      component: LazyChip,
      mode: "append",
    });

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    await waitFor(() => {
      expect(screen.getByTestId("lazy-chip").textContent).toBe("LazyChip");
    });
    expect(screen.getByTestId("host")).toBeTruthy();
  });

  it("memo(RowAction) provided to a ROW tag renders and receives its row props", async () => {
    // Proves props still flow through the new ComponentType<P> typing.
    function RowAction({ branchName }: { readonly branchName?: string }) {
      return <span data-testid="row-action">{branchName ?? "no-branch"}</span>;
    }
    const MemoAction = memo(RowAction);

    contributionRegistry.provide("branch-row.actions", {
      pluginId: "@test/memo-row",
      component: MemoAction,
      mode: "append",
    });

    render(
      <OverridableSlot tag="branch-row.actions" branchName="feature/test">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    await waitFor(() => {
      expect(screen.getByTestId("row-action").textContent).toBe("feature/test");
    });
    expect(screen.getByTestId("host")).toBeTruthy();
  });

  it("a class component provided to a chrome tag renders (ComponentType includes ComponentClass)", async () => {
    // ComponentType<P> = FunctionComponent<P> | ComponentClass<P>.
    // The old typeof === "function" check accepted classes (they are
    // functions), but the new residual arm must also accept them.
    class ChipClass extends ReactComponent {
      render() {
        return <span data-testid="class-chip">ClassChip</span>;
      }
    }

    contributionRegistry.provide("toolbar.right", {
      pluginId: "@test/class-chip",
      component: ChipClass,
      mode: "append",
    });

    render(
      <OverridableSlot tag="toolbar.right">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );

    await flushAsync();

    await waitFor(() => {
      expect(screen.getByTestId("class-chip").textContent).toBe("ClassChip");
    });
    expect(screen.getByTestId("host")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// slotProps reference stability
// ---------------------------------------------------------------------------
// `const { tag, children, ...rest } = props` allocates a fresh object every
// render. Handed through unchanged it defeated ContributionItem's memo() and
// re-fired HtmlMountAdapter's `[slotProps]` effect — one update() into every
// JsComponent instance on every parent render.

describe("OverridableSlot — slotProps reference stability", () => {
  it("keeps slotProps referentially stable across re-renders with equal props", async () => {
    const seen: unknown[] = [];
    function RowAction(props: { readonly branchName?: string }) {
      seen.push(props);
      return <span data-testid="row-action">{props.branchName}</span>;
    }

    contributionRegistry.provide("branch-row.actions", {
      pluginId: "@test/stable-props",
      component: RowAction,
      mode: "append",
    });

    const { rerender } = render(
      <OverridableSlot tag="branch-row.actions" branchName="feature/test">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );
    await flushAsync();

    // Identical prop values, but a fresh children element — so
    // memo(OverridableSlot) cannot bail out and the body genuinely re-runs
    // with a newly destructured rest object.
    rerender(
      <OverridableSlot tag="branch-row.actions" branchName="feature/test">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );
    await flushAsync();

    expect(seen).toHaveLength(1);
  });

  it("produces a new slotProps reference when a prop value changes", async () => {
    const seen: string[] = [];
    function RowAction({ branchName }: { readonly branchName?: string }) {
      seen.push(branchName ?? "none");
      return <span data-testid="row-action">{branchName}</span>;
    }

    contributionRegistry.provide("branch-row.actions", {
      pluginId: "@test/changing-props",
      component: RowAction,
      mode: "append",
    });

    const { rerender } = render(
      <OverridableSlot tag="branch-row.actions" branchName="feature/one">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );
    await flushAsync();

    rerender(
      <OverridableSlot tag="branch-row.actions" branchName="feature/two">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );
    await flushAsync();

    expect(seen).toEqual(["feature/one", "feature/two"]);
    await waitFor(() => {
      expect(screen.getByTestId("row-action").textContent).toBe("feature/two");
    });
  });

  // The JsComponent arm is where the churn actually cost something: a fresh
  // slotProps object re-fired HtmlMountAdapter's `[slotProps]` effect, so every
  // mounted instance took an update() call on every parent render.
  it("does not re-fire HtmlMountAdapter's update() on a re-render with equal props", async () => {
    const update = vi.fn();
    const branded = defineJsComponent<BranchRowSlotProps, PluginContract>(
      (el) => {
        const node = document.createElement("span");
        node.setAttribute("data-testid", "js-chip");
        el.appendChild(node);
        return { update };
      }
    );

    contributionRegistry.provide("branch-row.actions", {
      pluginId: "@test/js-update",
      component: branded,
      mode: "append",
    });

    const { rerender } = render(
      <OverridableSlot tag="branch-row.actions" branchName="feature/one">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );
    await flushAsync();
    await waitFor(() => {
      expect(screen.getByTestId("js-chip")).toBeTruthy();
    });

    // The `[slotProps]` effect also fires once on mount, after the mount
    // effect has created the instance. Clear so the assertions below are
    // about re-renders alone.
    update.mockClear();

    // Equal props, fresh children element — the parent really re-renders.
    rerender(
      <OverridableSlot tag="branch-row.actions" branchName="feature/one">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );
    await flushAsync();

    expect(update).not.toHaveBeenCalled();

    rerender(
      <OverridableSlot tag="branch-row.actions" branchName="feature/two">
        <span data-testid="host">Host</span>
      </OverridableSlot>
    );
    await flushAsync();

    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith({ branchName: "feature/two" });
  });
});

// ---------------------------------------------------------------------------
// slotPropsSignature — the memo key's contract
// ---------------------------------------------------------------------------
// It is a useMemo dependency, so a collision serves a contribution stale
// props. These pin the three properties that make it safe to key on.

type Props = Record<string, unknown>;

describe("slotPropsSignature", () => {
  it("is independent of property insertion order", () => {
    expect(slotPropsSignature({ a: 1, b: "x" })).toBe(
      slotPropsSignature({ b: "x", a: 1 })
    );
  });

  it("distinguishes a missing key from an explicitly undefined one", () => {
    expect(slotPropsSignature({})).not.toBe(
      slotPropsSignature({ k: undefined })
    );
  });

  // Annotated rather than inferred: a heterogeneous it.each table widens to a
  // union of its column types, and the callback params then no longer satisfy
  // slotPropsSignature's Record<string, unknown>.
  const distinctPairs: [string, Props, Props][] = [
    ["number vs string", { k: 1 }, { k: "1" }],
    ["boolean vs string", { k: true }, { k: "true" }],
    ["undefined vs null", { k: undefined }, { k: null }],
    ["null vs string", { k: null }, { k: "null" }],
    // Both JSON.stringify to null, so the signature must not carry the raw
    // value — it carries String(value).
    ["NaN vs Infinity", { k: NaN }, { k: Infinity }],
    // String(-0) is "0", so -0 needs its own encoding.
    ["-0 vs 0", { k: -0 }, { k: 0 }],
    // ...and that encoding must not collide with the string it spells.
    ["-0 vs the string '-0'", { k: -0 }, { k: "-0" }],
  ];

  it.each(distinctPairs)("distinguishes %s", (_label, a, b) => {
    expect(slotPropsSignature(a)).not.toBe(slotPropsSignature(b));
  });

  it("is equal for equal primitive content", () => {
    expect(slotPropsSignature({ revisionHash: "ab", revisionNumber: 42 })).toBe(
      slotPropsSignature({ revisionHash: "ab", revisionNumber: 42 })
    );
  });

  const nonPrimitive: [string, Props][] = [
    ["an object", { k: {} }],
    ["an array", { k: [1] }],
    ["a function", { k: () => undefined }],
    // Two distinct symbols with one description both stringify to
    // "Symbol(x)", so a symbol has no faithful string form either.
    ["a symbol", { k: Symbol("x") }],
  ];

  it.each(nonPrimitive)(
    "returns null for %s, so that slot is unmemoised",
    (_label, props) => {
      expect(slotPropsSignature(props)).toBeNull();
    }
  );
});
