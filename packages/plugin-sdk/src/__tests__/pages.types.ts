// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Compile-only type assertions for page contributions via provide().
// This file is NOT a Vitest test and is never executed: `build:check` (tsc
// --noEmit over src/**, run by `build`) compiling it without errors IS the
// assertion. tsdown excludes `src/**/__tests__/**`, so nothing here reaches
// dist/.

/* eslint-disable @typescript-eslint/no-empty-function */

import { defineJsComponent } from "../defineJsComponent";
import { definePluginRenderer } from "../renderer/definePluginRenderer";
import { lazySlot } from "../slots";

import type { PluginContract } from "../pluginContract";
import type { RendererRegistrar } from "../renderer/definePluginRenderer";
import type { EmptySlotProps, SlotComponentType } from "../slots";

// --- Test contract -------------------------------------------------------

interface TestContract extends PluginContract {
  renderer: {
    data: {
      theme: string;
    };
  };
}

// Mirrors jsComponent.types.ts #19 — a contract with no overlap with
// TestContract, so a component branded against it is nominally distinct.
interface OtherContract extends PluginContract {
  main: { data: { other: boolean } };
}

// =========================================================================
// Positive controls — must compile cleanly
// =========================================================================

// (#1) provide() with a page tag, a React component, and nav opts compiles.
function _providePageComponent(reg: RendererRegistrar<TestContract>) {
  const Page: SlotComponentType<EmptySlotProps> = () => null;
  reg.provide("page:explorer", Page, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _providePageComponent;

// (#2) provide() with a page tag and a branded lazy loader compiles.
function _providePageLazy(reg: RendererRegistrar<TestContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: (() => null) as SlotComponentType<EmptySlotProps>,
    })
  );
  reg.provide("page:explorer", branded, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _providePageLazy;

// (#3) provide() with a page tag and keepAlive compiles.
function _providePageKeepAlive(reg: RendererRegistrar<TestContract>) {
  const Page: SlotComponentType<EmptySlotProps> = () => null;
  reg.provide("page:explorer", Page, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
    keepAlive: true,
  });
}
void _providePageKeepAlive;

// (#4) provide() with a page tag and all nav fields compiles.
function _providePageFullNav(reg: RendererRegistrar<TestContract>) {
  const Page: SlotComponentType<EmptySlotProps> = () => null;
  reg.provide("page:explorer", Page, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
      priority: 10,
      contributesTo: "branches",
      description: "A branch explorer",
      defaultView: true,
    },
  });
}
void _providePageFullNav;

// (#5) provide() with a page tag via definePluginRenderer — end-to-end.
const _e2ePage = definePluginRenderer<TestContract>(() => ({
  register(reg) {
    const Page: SlotComponentType<EmptySlotProps> = () => null;
    reg.provide("page:explorer", Page, {
      nav: {
        scope: "repository-tabs",
        label: "Explorer",
        icon: "folder",
      },
    });
    return undefined;
  },
}));
void _e2ePage;

// (#6) A zero-arity component as a page body compiles.
function _providePageZeroArity(reg: RendererRegistrar<TestContract>) {
  const Page = () => null;
  reg.provide("page:explorer", Page, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _providePageZeroArity;

// (#14) A branded JsComponent as a page body compiles. Page bodies render
// through the same HtmlMountAdapter tier slots use, so the factory arm is
// accepted here too.
function _providePageJsComponent(reg: RendererRegistrar<TestContract>) {
  const branded = defineJsComponent<EmptySlotProps, TestContract>(
    (_el, _props, _ctx) => ({})
  );
  reg.provide("page:explorer", branded, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _providePageJsComponent;

// (#15) A branded JsComponent page body with keepAlive compiles — the
// instance stays alive while the page is hidden.
function _providePageJsComponentKeepAlive(
  reg: RendererRegistrar<TestContract>
) {
  const branded = defineJsComponent<EmptySlotProps, TestContract>(
    (_el, _props, _ctx) => ({})
  );
  reg.provide("page:explorer", branded, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
    keepAlive: true,
  });
}
void _providePageJsComponentKeepAlive;

// (#16) A lazy loader resolving a branded JsComponent compiles for a page.
function _providePageLazyJsComponent(reg: RendererRegistrar<TestContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: defineJsComponent<EmptySlotProps, TestContract>(
        (_el, _props, _ctx) => ({})
      ),
    })
  );
  reg.provide("page:explorer", branded, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _providePageLazyJsComponent;

// (#17) A JsComponent page body via definePluginRenderer — end-to-end.
const _e2eJsComponentPage = definePluginRenderer<TestContract>(() => ({
  register(reg) {
    reg.provide(
      "page:explorer",
      defineJsComponent<EmptySlotProps, TestContract>(
        (_el, _props, _ctx) => ({})
      ),
      {
        nav: {
          scope: "repository-tabs",
          label: "Explorer",
          icon: "folder",
        },
      }
    );
    return undefined;
  },
}));
void _e2eJsComponentPage;

// =========================================================================
// Negative assertions — each @ts-expect-error must suppress a real error
// =========================================================================

// (#7) mode on a page tag is rejected — modes are meaningless for pages.
function _modeOnPageTag(reg: RendererRegistrar<TestContract>) {
  const Page: SlotComponentType<EmptySlotProps> = () => null;
  // @ts-expect-error — page opts do not accept `mode`; modes are slot-only
  reg.provide("page:explorer", Page, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
    mode: "append",
  });
}
void _modeOnPageTag;

// (#8) nav on a slot tag is rejected — nav is page-only.
function _navOnSlotTag(reg: RendererRegistrar<TestContract>) {
  const Component: SlotComponentType<EmptySlotProps> = () => null;
  // @ts-expect-error — slot opts do not accept `nav`; nav is page-only
  reg.provide("toolbar.main", Component, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _navOnSlotTag;

// (#9) A bare async function as a page body is rejected at the type level.
// The switch from `(props: P) => unknown` to React's ComponentType closed
// the structural ambiguity — a function returning a Promise is not a valid
// ComponentType (its return type is not ReactNode). Only branded loaders
// are accepted. (See slots.types.ts #19 for the parallel case.)
function _bareAsyncPageBodyRejected(reg: RendererRegistrar<TestContract>) {
  const bareLoader = () => Promise.resolve({ default: () => null });
  // @ts-expect-error — a function returning a Promise is not a ComponentType
  reg.provide("page:explorer", bareLoader, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _bareAsyncPageBodyRejected;

// (#10) A page body with unexpected required props is rejected.
function _pageBodyWrongProps(reg: RendererRegistrar<TestContract>) {
  const BadPage: SlotComponentType<{ readonly foo: string }> = (_props) => null;
  // @ts-expect-error — page body requires { foo: string } but pages receive no props
  reg.provide("page:explorer", BadPage, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _pageBodyWrongProps;

// (#11) A branded lazy loader with wrong props is rejected for a page tag.
function _pageLazyWrongProps(reg: RendererRegistrar<TestContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: ((_p: { readonly foo: string }) => null) as SlotComponentType<{
        readonly foo: string;
      }>,
    })
  );
  // @ts-expect-error — branded loader props ({ foo: string }) do not match page's EmptySlotProps
  reg.provide("page:explorer", branded, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _pageLazyWrongProps;

// (#12) Missing nav opts on a page tag is rejected — nav is required.
function _pageMissingNav(reg: RendererRegistrar<TestContract>) {
  const Page: SlotComponentType<EmptySlotProps> = () => null;
  // @ts-expect-error — page provide requires opts with nav
  reg.provide("page:explorer", Page);
}
void _pageMissingNav;

// (#13) Empty opts on a page tag is rejected — nav is required.
function _pageEmptyOpts(reg: RendererRegistrar<TestContract>) {
  const Page: SlotComponentType<EmptySlotProps> = () => null;
  // @ts-expect-error — page provide requires opts.nav
  reg.provide("page:explorer", Page, {});
}
void _pageEmptyOpts;

// (#18) A JsComponent branded against a different contract is rejected for a
// page body, same as for a slot (jsComponent.types.ts #19). Accepting the
// factory arm must not weaken the contract check.
function _pageJsComponentWrongContract(reg: RendererRegistrar<TestContract>) {
  const branded = defineJsComponent<EmptySlotProps, OtherContract>(
    (_el, _props, _ctx) => ({})
  );
  // @ts-expect-error — branded against OtherContract, not TestContract
  reg.provide("page:explorer", branded, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _pageJsComponentWrongContract;

// (#19) A JsComponent page body with unexpected required props is rejected —
// pages receive no props.
function _pageJsComponentWrongProps(reg: RendererRegistrar<TestContract>) {
  const branded = defineJsComponent<{ readonly foo: string }, TestContract>(
    (_el, _props, _ctx) => ({
      update(_p: { readonly foo: string }) {},
    })
  );
  // @ts-expect-error — branded JsComponent props ({ foo: string }) do not match page's EmptySlotProps
  reg.provide("page:explorer", branded, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _pageJsComponentWrongProps;

// (#20) A lazy loader resolving a JsComponent branded against a different
// contract is rejected for a page, same as the direct body in #18.
function _pageLazyJsComponentWrongContract(
  reg: RendererRegistrar<TestContract>
) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: defineJsComponent<EmptySlotProps, OtherContract>(
        (_el, _props, _ctx) => ({})
      ),
    })
  );
  // @ts-expect-error — lazily resolved JsComponent is branded against OtherContract
  reg.provide("page:explorer", branded, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _pageLazyJsComponentWrongContract;

// (#21) A lazy React page body carries no contract and stays accepted by a
// registrar of any contract.
function _pageLazyReactAnyContract(reg: RendererRegistrar<OtherContract>) {
  const branded = lazySlot(() =>
    Promise.resolve({
      default: (() => null) as SlotComponentType<EmptySlotProps>,
    })
  );
  reg.provide("page:explorer", branded, {
    nav: {
      scope: "repository-tabs",
      label: "Explorer",
      icon: "folder",
    },
  });
}
void _pageLazyReactAnyContract;
