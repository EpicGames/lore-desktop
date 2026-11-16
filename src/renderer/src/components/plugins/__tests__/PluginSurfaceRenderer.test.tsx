// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { lazySlot } from "@lore-vcs/desktop-plugins-sdk";
import { PluginBridgeContext } from "@lore-vcs/desktop-plugins-sdk/internal";
import {
  __resetPluginBridgeRegistryForTests,
  registerPluginBridge,
} from "@renderer/plugins/pluginBridgeRegistry";
import {
  __resetPluginDataStoreRegistryForTests,
  registerPluginDataStore,
} from "@renderer/plugins/pluginDataStoreRegistry";
import {
  __resetPluginErrorListenerForTests,
  registerActivePluginSurface,
} from "@renderer/plugins/pluginErrorListener";
import { act, render, screen } from "@testing-library/react";
import {
  lazy,
  memo,
  useContext,
  useEffect,
  useState,
  type ComponentType,
} from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  PluginSurfaceRenderer,
  __resetLazyPluginSurfaceCacheForTests,
} from "../PluginSurfaceRenderer";

import type {
  EmptySlotProps,
  PluginBridge,
  PluginContract,
} from "@lore-vcs/desktop-plugins-sdk";
import type { ContributionEntry } from "@renderer/plugins/contributionRegistry";
import type { PerPluginDataStore } from "@renderer/plugins/pluginDataStoreAdapter";

// Minimal stub store for tests — delegates to NOT_EXPOSED for all keys.
const NOT_EXPOSED = Object.freeze({ exposed: false, value: undefined });

function makeStubStore(): PerPluginDataStore {
  return {
    get: () => NOT_EXPOSED,
    subscribe: () => () => {},
    set: () => {},
    trackHandle: () => {},
    handleDataSubNext: () => {},
    handleDataSubEnd: () => {},
    getAsync: () => Promise.resolve(NOT_EXPOSED),
    handleDataNext: () => {},
    handleDataError: () => {},
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    onKeyEnd: () => ({ dispose() {} }),
    dispose: () => {},
  };
}

vi.mock("electron-log", () => {
  const fns = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  return { default: fns, ...fns };
});

const electronLog = (await import("electron-log")).default as unknown as {
  info: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
};

// Minimal structural stub. Tests exercise the renderer / boundary
// plumbing — bridge surface area is validated elsewhere.
function makeBridge(pluginId: string): PluginBridge {
  // Also register a stub data store so the component renders past the
  // dataStore null-guard, mirroring the runtime's PLUGIN_ACTIVATED flow.
  registerPluginDataStore(pluginId, makeStubStore());
  return {
    pluginId,
    log: vi.fn(),
    commands: {
      register: vi.fn(() => ({ dispose: vi.fn() })),
      execute: vi.fn(async () => undefined),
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
    dispose: vi.fn(),
  };
}

function makeEntry(
  pluginId: string,
  pageId: string,
  body: unknown = () => null
): ContributionEntry {
  return {
    pluginId,
    component: body,
    mode: "page",
    pageId,
    nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
  };
}

// Declares the body the way a plugin declares a lazy page, so mounting goes
// through the host's real lazySlot resolution (and its Suspense timing).
function lazyBody(Comp: ComponentType<Record<string, unknown>>) {
  return lazySlot(async () => ({ default: Comp }));
}

async function flushAsync(): Promise<void> {
  // React.lazy resolves its component after one microtask + one render pass.
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

beforeEach(() => {
  __resetPluginBridgeRegistryForTests();
  __resetPluginDataStoreRegistryForTests();
  __resetLazyPluginSurfaceCacheForTests();
  __resetPluginErrorListenerForTests();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("PluginSurfaceRenderer (bridge wiring)", () => {
  it("passes the plugin's bridge into the plugin subtree via PluginBridgeContext", async () => {
    const pluginId = "@urc/alpha";
    const bridge = makeBridge(pluginId);
    registerPluginBridge(pluginId, bridge);

    let seen: PluginBridge | null = null;
    function Surface() {
      seen = useContext(PluginBridgeContext);
      return <div data-testid="surface">alpha</div>;
    }
    const entry = makeEntry(pluginId, "w-1", lazyBody(Surface));

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    expect(screen.getByTestId("surface")).toBeTruthy();
    expect(seen).toBe(bridge);
  });

  it("renders nothing when the plugin's bridge is not yet registered", () => {
    const pluginId = "@urc/not-active";
    function Surface() {
      return <div data-testid="surface">never</div>;
    }
    const entry = makeEntry(pluginId, "w-1", lazyBody(Surface));

    const { container } = render(
      <PluginSurfaceRenderer pluginId={pluginId} entry={entry} />
    );

    expect(container.firstChild).toBeNull();
  });

  it("two surfaces for the same plugin share the same bridge instance", async () => {
    const pluginId = "@urc/alpha";
    const bridge = makeBridge(pluginId);
    registerPluginBridge(pluginId, bridge);

    const seen: (PluginBridge | null)[] = [];
    function SurfaceA() {
      seen.push(useContext(PluginBridgeContext));
      return <div data-testid="a">a</div>;
    }
    function SurfaceB() {
      seen.push(useContext(PluginBridgeContext));
      return <div data-testid="b">b</div>;
    }
    const entryA = makeEntry(pluginId, "w-a", lazyBody(SurfaceA));
    const entryB = makeEntry(pluginId, "w-b", lazyBody(SurfaceB));

    render(
      <>
        <PluginSurfaceRenderer pluginId={pluginId} entry={entryA} />
        <PluginSurfaceRenderer pluginId={pluginId} entry={entryB} />
      </>
    );
    await flushAsync();

    expect(seen.length).toBe(2);
    expect(seen[0]).toBe(bridge);
    expect(seen[1]).toBe(bridge);
    expect(seen[0]).toBe(seen[1]);
  });

  // Generous timeout: importing @epicgames/eds-react pulls the EDS bundle
  // through vitest's transform (~2s warm, but can exceed 15s under full-suite
  // pressure). The test itself is fast; the headroom absorbs it.
  it(
    "mounts a surface that renders EDS primitives",
    { timeout: 30_000 },
    async () => {
      const pluginId = "@urc/eds-test";
      const bridge = makeBridge(pluginId);
      registerPluginBridge(pluginId, bridge);

      const { Text } = await import("@epicgames/eds-react");
      function EdsSurface() {
        return (
          <div data-testid="eds-surface-root">
            <Text variant="uiMD">EDS primitive mounted</Text>
          </div>
        );
      }
      const entry = makeEntry(pluginId, "eds-w", lazyBody(EdsSurface));

      render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
      await flushAsync();

      const root = screen.getByTestId("eds-surface-root");
      expect(root).toBeTruthy();
      expect(screen.getByText("EDS primitive mounted")).toBeTruthy();
    }
  );

  it("surfaces for different plugins receive different bridge instances", async () => {
    const pluginA = "@urc/alpha";
    const pluginB = "@urc/beta";
    const bridgeA = makeBridge(pluginA);
    const bridgeB = makeBridge(pluginB);
    registerPluginBridge(pluginA, bridgeA);
    registerPluginBridge(pluginB, bridgeB);

    let seenA: PluginBridge | null = null;
    let seenB: PluginBridge | null = null;
    function SurfaceA() {
      seenA = useContext(PluginBridgeContext);
      return <div data-testid="a">a</div>;
    }
    function SurfaceB() {
      seenB = useContext(PluginBridgeContext);
      return <div data-testid="b">b</div>;
    }
    const entryA = makeEntry(pluginA, "w-1", lazyBody(SurfaceA));
    const entryB = makeEntry(pluginB, "w-1", lazyBody(SurfaceB));

    render(
      <>
        <PluginSurfaceRenderer pluginId={pluginA} entry={entryA} />
        <PluginSurfaceRenderer pluginId={pluginB} entry={entryB} />
      </>
    );
    await flushAsync();

    expect(seenA).toBe(bridgeA);
    expect(seenB).toBe(bridgeB);
    expect(seenA).not.toBe(seenB);
  });
});

describe("PluginSurfaceRenderer (host props channel)", () => {
  it("forwards hostProps to the plugin component", async () => {
    const pluginId = "@urc/alpha";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    let seen: Record<string, unknown> | null = null;
    function Surface(props: Record<string, unknown>) {
      seen = props;
      return <div data-testid="surface">props</div>;
    }
    const entry = makeEntry(pluginId, "w-props", lazyBody(Surface));

    render(
      <PluginSurfaceRenderer
        pluginId={pluginId}
        entry={entry}
        hostProps={{ probe: "value", count: 7 }}
      />
    );
    await flushAsync();

    expect(screen.getByTestId("surface")).toBeTruthy();
    expect(seen).toMatchObject({ probe: "value", count: 7 });
  });

  it("injects nothing when hostProps is omitted", async () => {
    const pluginId = "@urc/alpha";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    let seen: Record<string, unknown> | null = null;
    function Surface(props: Record<string, unknown>) {
      seen = props;
      return <div data-testid="surface">bare</div>;
    }
    const entry = makeEntry(pluginId, "w-no-props", lazyBody(Surface));

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    // The empty fallback must not smuggle a key into the subtree.
    expect(Object.keys(seen ?? {})).toEqual([]);
  });

  it("passes updated hostProps through on re-render", async () => {
    const pluginId = "@urc/alpha";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    const seen: unknown[] = [];
    function Surface({ label }: { label?: unknown }) {
      seen.push(label);
      return <div data-testid="surface">{String(label)}</div>;
    }
    const entry = makeEntry(
      pluginId,
      "w-update",
      lazyBody(Surface as ComponentType<Record<string, unknown>>)
    );

    const { rerender } = render(
      <PluginSurfaceRenderer
        pluginId={pluginId}
        entry={entry}
        hostProps={{ label: "first" }}
      />
    );
    await flushAsync();

    rerender(
      <PluginSurfaceRenderer
        pluginId={pluginId}
        entry={entry}
        hostProps={{ label: "second" }}
      />
    );
    await flushAsync();

    expect(seen).toContain("first");
    expect(seen).toContain("second");
    expect(screen.getByTestId("surface").textContent).toBe("second");
  });
});

describe("PluginSurfaceRenderer (re-render behaviour)", () => {
  // Hoisted alongside stableEntry: the body is part of the entry, and the
  // entry's identity is what the memo assertion below turns on.
  let renders = 0;
  function StableSurface() {
    renders++;
    return <div data-testid="surface">memo</div>;
  }

  // Props held outside the parent so their identity survives a parent render.
  const stableEntry = makeEntry(
    "@urc/alpha",
    "w-memo",
    lazyBody(StableSurface)
  );
  const stableHostProps = { label: "stable" };

  it("does not re-render the plugin when a parent re-renders with unchanged props", async () => {
    const pluginId = "@urc/alpha";
    registerPluginBridge(pluginId, makeBridge(pluginId));
    renders = 0;

    let bumpParent = () => {};
    function Parent() {
      const [, setTick] = useState(0);
      bumpParent = () => setTick((t) => t + 1);
      return (
        <PluginSurfaceRenderer
          pluginId={pluginId}
          entry={stableEntry}
          hostProps={stableHostProps}
        />
      );
    }

    render(<Parent />);
    await flushAsync();
    expect(renders).toBe(1);

    act(() => {
      bumpParent();
    });
    await flushAsync();

    // memo() stops an unrelated parent update propagating into the plugin.
    expect(renders).toBe(1);
  });

  it("re-renders the plugin when hostProps identity changes", async () => {
    // Guards against the memo above being inert: a real prop change must pass.
    const pluginId = "@urc/beta";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    let changeRenders = 0;
    function Surface() {
      changeRenders++;
      return <div data-testid="surface">memo</div>;
    }
    const entry = makeEntry(pluginId, "w-memo-change", lazyBody(Surface));

    let setLabel = (_: string) => {};
    function Parent() {
      const [label, set] = useState("first");
      setLabel = set;
      return (
        <PluginSurfaceRenderer
          pluginId={pluginId}
          entry={entry}
          hostProps={{ label }}
        />
      );
    }

    render(<Parent />);
    await flushAsync();
    expect(changeRenders).toBe(1);

    act(() => {
      setLabel("second");
    });
    await flushAsync();

    expect(changeRenders).toBe(2);
  });
});

describe("PluginSurfaceRenderer (render-phase errors)", () => {
  // Suppress the expected jsdom / React console.error noise during the
  // render-throw tests — the error boundary is what we're testing.
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("renders the [Plugin failed] fallback chip with the error message as tooltip", async () => {
    const pluginId = "@urc/alpha";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    function Boom(): JSX.Element {
      throw new Error("surface exploded");
    }
    const entry = makeEntry(pluginId, "boom", lazyBody(Boom));

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    const chip = screen.getByText("[Plugin failed]");
    expect(chip.getAttribute("title")).toBe("surface exploded");

    expect(electronLog.error).toHaveBeenCalled();
    const [message] = electronLog.error.mock.calls[0];
    expect(message).toContain(pluginId);
    expect(message).toContain(entry.pageId);
  });

  it("contains a throw raised while reading a host prop", async () => {
    // Pins the spread inside PluginErrorBoundary; hoisted above it, this
    // throw would escape the subtree.
    const pluginId = "@urc/alpha";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    function Boom({ explode }: { explode?: unknown }): JSX.Element {
      throw new Error(`host prop was ${String(explode)}`);
    }
    const entry = makeEntry(
      pluginId,
      "boom-props",
      lazyBody(Boom as ComponentType<Record<string, unknown>>)
    );

    render(
      <PluginSurfaceRenderer
        pluginId={pluginId}
        entry={entry}
        hostProps={{ explode: "here" }}
      />
    );
    await flushAsync();

    const chip = screen.getByText("[Plugin failed]");
    expect(chip.getAttribute("title")).toBe("host prop was here");
  });

  it("keeps a sibling surface rendering when its neighbor throws", async () => {
    const pluginId = "@urc/alpha";
    const bridge = makeBridge(pluginId);
    registerPluginBridge(pluginId, bridge);

    function Boom(): JSX.Element {
      throw new Error("nope");
    }
    function Ok() {
      return <div data-testid="ok">alive</div>;
    }
    const boomEntry = makeEntry(pluginId, "boom", lazyBody(Boom));
    const okEntry = makeEntry(pluginId, "ok", lazyBody(Ok));

    render(
      <>
        <PluginSurfaceRenderer pluginId={pluginId} entry={boomEntry} />
        <PluginSurfaceRenderer pluginId={pluginId} entry={okEntry} />
      </>
    );
    await flushAsync();

    expect(screen.getByText("[Plugin failed]")).toBeTruthy();
    expect(screen.getByTestId("ok")).toBeTruthy();
  });
});

describe("PluginSurfaceRenderer (async error attribution)", () => {
  it("registers the surface with the host-level error listener on mount", async () => {
    const pluginId = "@urc/alpha";
    registerPluginBridge(pluginId, makeBridge(pluginId));
    function Surface() {
      return <div>surface</div>;
    }
    const entry = makeEntry(pluginId, "w-1", lazyBody(Surface));

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    // A synthetic unhandled rejection dispatched after mount should include
    // the surface's identity in the active-surfaces snapshot on log.
    const event = new Event("unhandledrejection") as PromiseRejectionEvent;
    Object.defineProperty(event, "reason", {
      value: new Error("async boom"),
    });
    window.dispatchEvent(event);

    expect(electronLog.warn).toHaveBeenCalled();
    const call = electronLog.warn.mock.calls.find((c) =>
      String(c[0]).includes("unhandled rejection")
    );
    expect(call).toBeTruthy();
    // `call` layout: [label, reason, "active surfaces:", snapshot]
    const snapshot = call?.[3];
    expect(snapshot).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ pluginId, surfaceId: entry.pageId }),
      ])
    );
  });

  it("logs an async error event via the window-level error listener", () => {
    const pluginId = "@urc/alpha";
    const surfaceId = "w-1";
    // Installing a registration is enough to install the listeners once.
    registerActivePluginSurface(
      `${pluginId}::${surfaceId}`,
      pluginId,
      surfaceId
    );

    const err = new Error("surface effect failed");
    const event = new ErrorEvent("error", {
      error: err,
      message: err.message,
    });
    window.dispatchEvent(event);

    expect(electronLog.warn).toHaveBeenCalled();
    const call = electronLog.warn.mock.calls.find((c) =>
      String(c[0]).includes("async error")
    );
    expect(call).toBeTruthy();
    const snapshot = call?.[3];
    expect(snapshot).toEqual(
      expect.arrayContaining([expect.objectContaining({ pluginId, surfaceId })])
    );
  });

  it("unregisters the surface on unmount so stale entries don't pollute the snapshot", async () => {
    const pluginId = "@urc/alpha";
    registerPluginBridge(pluginId, makeBridge(pluginId));
    function Surface() {
      useEffect(() => {
        // no-op — we just want a mount/unmount cycle.
      }, []);
      return <div>surface</div>;
    }
    const entry = makeEntry(pluginId, "w-gone", lazyBody(Surface));

    const { unmount } = render(
      <PluginSurfaceRenderer pluginId={pluginId} entry={entry} />
    );
    await flushAsync();
    unmount();

    const event = new Event("unhandledrejection") as PromiseRejectionEvent;
    Object.defineProperty(event, "reason", { value: "after-unmount" });
    window.dispatchEvent(event);

    const call = electronLog.warn.mock.calls.find((c) =>
      String(c[0]).includes("unhandled rejection")
    );
    const snapshot = (call?.[3] ?? []) as Array<{
      pluginId: string;
      surfaceId: string;
    }>;
    expect(snapshot.find((w) => w.surfaceId === entry.pageId)).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// getLazyPluginSurface resolution — one case per kind of body the registry
// can carry (lazySlot, plain component, JsComponent, invalid), which is where
// the discrimination between them is decided.
// ---------------------------------------------------------------------------

describe("getLazyPluginSurface resolution (body kinds)", () => {
  it("resolves a branded lazySlot body via its declared loader", async () => {
    const pluginId = "@urc/lazy-test";
    const pageId = "lazy-page";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    const loaderSpy = vi.fn(async () => ({
      default: (() => (
        <div data-testid="lazy-surface">lazy-loaded</div>
      )) as ComponentType<Record<string, unknown>>,
    }));

    const entry: ContributionEntry = {
      pluginId,
      component: lazySlot(loaderSpy),
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    expect(screen.getByTestId("lazy-surface")).toBeTruthy();
    expect(screen.getByTestId("lazy-surface").textContent).toBe("lazy-loaded");
    // The loader must have been invoked — this is the regression guard.
    expect(loaderSpy).toHaveBeenCalledTimes(1);
  });

  it("resolves a plain React component without any dynamic import", async () => {
    const pluginId = "@urc/func-test";
    const pageId = "func-page";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    function DirectSurface() {
      return <div data-testid="direct-surface">direct</div>;
    }

    const entry: ContributionEntry = {
      pluginId,
      component: DirectSurface,
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    expect(screen.getByTestId("direct-surface")).toBeTruthy();
    expect(screen.getByTestId("direct-surface").textContent).toBe("direct");
  });

  // --- null/undefined body renders nothing and logs ---

  it("renders nothing and logs for a null body", async () => {
    const pluginId = "@urc/null-test";
    const pageId = "null-page";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    const entry: ContributionEntry = {
      pluginId,
      component: null,
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    const { container } = render(
      <PluginSurfaceRenderer pluginId={pluginId} entry={entry} />
    );
    await flushAsync();

    expect(container.innerHTML).toBe("");
    expect(electronLog.warn).toHaveBeenCalled();
    const warnCall = electronLog.warn.mock.calls.find((c: unknown[]) =>
      String(c[0]).includes("skipped surface")
    );
    expect(warnCall).toBeTruthy();
  });

  it("renders nothing and logs for an undefined body", async () => {
    const pluginId = "@urc/undef-test";
    const pageId = "undef-page";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    const entry: ContributionEntry = {
      pluginId,
      component: undefined,
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    const { container } = render(
      <PluginSurfaceRenderer pluginId={pluginId} entry={entry} />
    );
    await flushAsync();

    expect(container.innerHTML).toBe("");
    expect(electronLog.warn).toHaveBeenCalled();
    const warnCall = electronLog.warn.mock.calls.find((c: unknown[]) =>
      String(c[0]).includes("skipped surface")
    );
    expect(warnCall).toBeTruthy();
  });

  // --- JsComponent as page body mounts through HtmlMountAdapter ---
  // Replaces "renders nothing and logs for a JsComponent page body (not
  // supported as page)". A defineJsComponent() factory is now a valid page
  // body, so the assertion is inverted: the factory receives the host
  // container and the DOM it writes lands in the document.

  it("mounts a JsComponent page body and hands it the host container", async () => {
    const { defineJsComponent } = await import("@lore-vcs/desktop-plugins-sdk");
    const pluginId = "@urc/jscomp-page-test";
    const pageId = "jscomp-page";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    const containers: HTMLElement[] = [];
    const branded = defineJsComponent<EmptySlotProps, PluginContract>(
      (el, _props, _ctx) => {
        containers.push(el);
        const node = document.createElement("div");
        node.setAttribute("data-testid", "jscomp-page-body");
        node.textContent = "js page";
        el.appendChild(node);
        return {};
      }
    );

    const entry: ContributionEntry = {
      pluginId,
      component: branded,
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);

    const body = await screen.findByTestId("jscomp-page-body");
    expect(body.textContent).toBe("js page");
    // Exactly one factory call, into the container the host supplied.
    expect(containers).toHaveLength(1);
    expect(containers[0].contains(body)).toBe(true);
    expect(
      electronLog.warn.mock.calls.filter((c: unknown[]) =>
        String(c[0]).includes("skipped surface")
      )
    ).toHaveLength(0);
  });

  it("mounts a JsComponent resolved by a lazySlot page body", async () => {
    const { defineJsComponent } = await import("@lore-vcs/desktop-plugins-sdk");
    const pluginId = "@urc/jscomp-lazy-page-test";
    const pageId = "jscomp-lazy-page";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    const branded = defineJsComponent<EmptySlotProps, PluginContract>(
      (el, _props, _ctx) => {
        const node = document.createElement("div");
        node.setAttribute("data-testid", "jscomp-lazy-body");
        node.textContent = "lazy js page";
        el.appendChild(node);
        return {};
      }
    );
    const loaderSpy = vi.fn(async () => ({ default: branded }));

    const entry: ContributionEntry = {
      pluginId,
      // The loader's module default is a JsComponent, not a React component —
      // the shared adapter is what makes this resolvable.
      component: lazySlot(loaderSpy),
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);

    const body = await screen.findByTestId("jscomp-lazy-body");
    expect(body.textContent).toBe("lazy js page");
    expect(loaderSpy).toHaveBeenCalledTimes(1);
  });

  // --- string / plain object: now contained by error boundary ---
  // OLD: asserted container.innerHTML === "" — the typeof guard rejected
  // them before they reached React. That guard also rejected memo(),
  // forwardRef(), and lazy(). Removing it means invalid values reach
  // React, which throws; PluginErrorBoundary catches the throw and
  // renders "[Plugin failed]". The containment IS the contract.

  it("contains a string body via PluginErrorBoundary (residual arm, not empty output)", async () => {
    const pluginId = "@urc/string-test";
    const pageId = "string-page";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    // Suppress React console.error from the error boundary.
    vi.spyOn(console, "error").mockImplementation(() => {});

    const entry: ContributionEntry = {
      pluginId,
      component: "some/path.js",
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    // The error boundary contains the failure — not empty output.
    expect(screen.getByText("[Plugin failed]")).toBeTruthy();
  });

  it("contains a plain object body via PluginErrorBoundary (residual arm, not empty output)", async () => {
    const pluginId = "@urc/obj-test";
    const pageId = "obj-page";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    // Suppress React console.error from the error boundary.
    vi.spyOn(console, "error").mockImplementation(() => {});

    const entry: ContributionEntry = {
      pluginId,
      component: { notAComponent: true },
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    // The error boundary contains the failure — not empty output.
    expect(screen.getByText("[Plugin failed]")).toBeTruthy();
  });

  it("treats a bare async function as a component (function branch), not as a URL to import", async () => {
    // A bare async function is typeof "function", so it takes the function
    // branch and gets wrapped in React.lazy — not the URL-fabrication path.
    // This is by design: the brand exists precisely because arity-sniffing
    // can't distinguish a zero-arg component from a lazy loader at runtime.
    // We verify no warn log is emitted (the invalid-body path was not taken).
    const pluginId = "@urc/async-test";
    const pageId = "async-page";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    const entry: ContributionEntry = {
      pluginId,
      component: async () => ({ default: () => null }),
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);

    // No warn log — the function branch handled it, not the invalid-body path.
    const warnCalls = electronLog.warn.mock.calls.filter((c: unknown[]) =>
      String(c[0]).includes("skipped surface")
    );
    expect(warnCalls).toHaveLength(0);
  });

  it("@lore/branch-explorer page body resolves through the lazySlot loader path", async () => {
    // Simulates the exact provide() call from @lore/branch-explorer's
    // renderer.ts: lazySlot(() => import("./pages/branchExplorerPage")).
    // The loader must be invoked — not bypassed by URL convention.
    const pluginId = "@lore/branch-explorer";
    const pageId = "main";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    const loaderSpy = vi.fn(async () => ({
      default: (() => (
        <div data-testid="branch-explorer">Branch Explorer</div>
      )) as ComponentType<Record<string, unknown>>,
    }));

    const entry: ContributionEntry = {
      pluginId,
      component: lazySlot(loaderSpy),
      mode: "page",
      pageId,
      nav: {
        scope: "repository-tabs",
        label: "Explorer view",
        icon: "BranchIcon",
        priority: 35,
        contributesTo: "branches",
        defaultView: true,
        description: "Displays branches in a visualizer",
      },
      keepAlive: true,
    };

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    expect(screen.getByTestId("branch-explorer")).toBeTruthy();
    expect(screen.getByTestId("branch-explorer").textContent).toBe(
      "Branch Explorer"
    );
    // The declared loader was called — not a fabricated URL.
    expect(loaderSpy).toHaveBeenCalledTimes(1);
  });

  // --- memo() and lazy() page bodies render (acceptance proof) ---

  it("a memo() page body renders its output into the DOM", async () => {
    const pluginId = "@urc/memo-page-test";
    const pageId = "memo-page";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    function PageBody() {
      return <div data-testid="memo-page-surface">memo page</div>;
    }
    const MemoPage = memo(PageBody) as ComponentType<Record<string, unknown>>;

    const entry: ContributionEntry = {
      pluginId,
      component: MemoPage,
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    expect(screen.getByTestId("memo-page-surface")).toBeTruthy();
    expect(screen.getByTestId("memo-page-surface").textContent).toBe(
      "memo page"
    );
  });

  // The residual arm no longer wraps in lazy(), so a pre-wrapped
  // React.lazy() page body passes through to React unexamined and
  // renders correctly — <Suspense> in the render path handles it.
  it("a raw React.lazy() page body renders its output into the DOM", async () => {
    const pluginId = "@urc/lazy-page-test";
    const pageId = "lazy-page-body";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    function PageBody() {
      return <div data-testid="lazy-page-surface">lazy page</div>;
    }
    const LazyPage = lazy(async () => ({
      default: PageBody as ComponentType<Record<string, unknown>>,
    }));

    const entry: ContributionEntry = {
      pluginId,
      component: LazyPage,
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    expect(screen.getByTestId("lazy-page-surface")).toBeTruthy();
    expect(screen.getByTestId("lazy-page-surface").textContent).toBe(
      "lazy page"
    );
  });

  it("a lazySlot() page body renders (the correct SDK mechanism for lazy pages)", async () => {
    // This is the existing test "resolves a branded lazySlot body via its
    // declared loader" — duplicated here to show the contrast with the
    // double-wrap case above. lazySlot() is the intended mechanism.
    const pluginId = "@urc/lazy-slot-page-test";
    const pageId = "lazy-slot-page";
    registerPluginBridge(pluginId, makeBridge(pluginId));

    function PageBody() {
      return <div data-testid="lazy-slot-surface">lazy slot page</div>;
    }

    const entry: ContributionEntry = {
      pluginId,
      component: lazySlot(async () => ({
        default: PageBody as ComponentType<Record<string, unknown>>,
      })),
      mode: "page",
      pageId,
      nav: { scope: "repository-tabs", label: pageId, icon: "FileIcon" },
    };

    render(<PluginSurfaceRenderer pluginId={pluginId} entry={entry} />);
    await flushAsync();

    expect(screen.getByTestId("lazy-slot-surface")).toBeTruthy();
    expect(screen.getByTestId("lazy-slot-surface").textContent).toBe(
      "lazy slot page"
    );
  });
});
