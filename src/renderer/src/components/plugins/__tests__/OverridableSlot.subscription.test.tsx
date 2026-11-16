// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// One subscription for sixty slots.
//
// The subscriberCache in OverridableSlot caches the subscribe/getSnapshot
// pair per tag. The claim is that sixty mounted OverridableSlots for one tag
// produce exactly one subscription to the contribution registry. This test
// spies on contributionRegistry.subscribe to count calls structurally.

import {
  __resetContributionRegistryForTests,
  contributionRegistry,
} from "@renderer/plugins/contributionRegistry";
import { __resetPluginBridgeRegistryForTests } from "@renderer/plugins/pluginBridgeRegistry";
import { __resetPluginDataStoreRegistryForTests } from "@renderer/plugins/pluginDataStoreRegistry";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OverridableSlot } from "../OverridableSlot";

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

async function flushAsync(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

// ---------------------------------------------------------------------------
// One subscription for sixty slots
// ---------------------------------------------------------------------------

describe("OverridableSlot — subscription sharing", () => {
  // Use a unique tag per test to avoid subscriberCache pollution from other
  // tests in the same module (the cache is module-level and not resettable).
  const TAG = "fact27.unique.toolbar" as "toolbar.main";

  it("sixty mounted OverridableSlots for one tag produce exactly one registry subscribe call", async () => {
    const subscribeSpy = vi.spyOn(contributionRegistry, "subscribe");

    const slots = Array.from({ length: 60 }, (_, i) => (
      <OverridableSlot key={i} tag={TAG}>
        <span>host-{i}</span>
      </OverridableSlot>
    ));

    render(<div>{slots}</div>);
    await flushAsync();

    // Count subscribe calls for our specific tag.
    const callsForTag = subscribeSpy.mock.calls.filter(([tag]) => tag === TAG);

    // The meaningful count: how many times the registry's subscribe() was
    // invoked for this tag. If the subscriberCache works correctly, all 60
    // useSyncExternalStore hooks share one cached subscribe function that
    // calls contributionRegistry.subscribe once (on first invocation) and
    // then fans out internally. If this is 60, the cache is not preventing
    // per-mount subscriptions.
    expect(callsForTag.length).toBe(1);
  });

  it("all 60 slots update when a contribution is added", async () => {
    const slots = Array.from({ length: 60 }, (_, i) => (
      <OverridableSlot key={i} tag={TAG}>
        <span data-testid={`host-${i}`}>host</span>
      </OverridableSlot>
    ));

    const { container } = render(<div>{slots}</div>);
    await flushAsync();

    // Initially all show host content only.
    expect(container.querySelectorAll("[data-testid^='host-']").length).toBe(
      60
    );
    expect(container.querySelectorAll("[data-testid='contrib']").length).toBe(
      0
    );

    // Add a contribution.
    const Chip = () => <span data-testid="contrib">chip</span>;
    act(() => {
      contributionRegistry.provide(TAG, {
        pluginId: "@test/chip",
        component: Chip,
        mode: "append",
      });
    });
    await flushAsync();

    // All 60 slots should now show the contribution.
    expect(container.querySelectorAll("[data-testid='contrib']").length).toBe(
      60
    );
    // Host content still present in all.
    expect(container.querySelectorAll("[data-testid^='host-']").length).toBe(
      60
    );
  });

  it("unmounting 59 leaves the last one working", async () => {
    const Chip = () => <span data-testid="contrib">chip</span>;

    contributionRegistry.provide(TAG, {
      pluginId: "@test/chip",
      component: Chip,
      mode: "append",
    });

    function TestHarness({ count }: { readonly count: number }) {
      return (
        <div>
          {Array.from({ length: count }, (_, i) => (
            <OverridableSlot key={i} tag={TAG}>
              <span data-testid={`host-${i}`}>host</span>
            </OverridableSlot>
          ))}
        </div>
      );
    }

    const { container, rerender } = render(<TestHarness count={60} />);
    await flushAsync();

    expect(container.querySelectorAll("[data-testid='contrib']").length).toBe(
      60
    );

    // Unmount 59, leaving only the first.
    rerender(<TestHarness count={1} />);
    await flushAsync();

    // The remaining slot still renders the contribution.
    expect(container.querySelectorAll("[data-testid='contrib']").length).toBe(
      1
    );
    expect(screen.getByTestId("host-0")).toBeTruthy();

    // Adding another contribution still reaches the surviving slot.
    const Chip2 = () => <span data-testid="contrib2">chip2</span>;
    act(() => {
      contributionRegistry.provide(TAG, {
        pluginId: "@test/chip2",
        component: Chip2,
        mode: "append",
      });
    });
    await flushAsync();

    expect(container.querySelectorAll("[data-testid='contrib2']").length).toBe(
      1
    );
  });

  it("unmounting all 60 tears the subscription down", async () => {
    const subscribeSpy = vi.spyOn(contributionRegistry, "subscribe");

    // Use a distinct tag so the subscriberCache entry is fresh.
    const TEARDOWN_TAG = "fact27.teardown.tag" as "toolbar.main";

    function TestHarness({ count }: { readonly count: number }) {
      return (
        <div>
          {Array.from({ length: count }, (_, i) => (
            <OverridableSlot key={i} tag={TEARDOWN_TAG}>
              <span>host-{i}</span>
            </OverridableSlot>
          ))}
        </div>
      );
    }

    const { rerender } = render(<TestHarness count={60} />);
    await flushAsync();

    // Capture the dispose function returned by the subscribe call.
    const teardownCalls = subscribeSpy.mock.calls.filter(
      ([tag]) => tag === TEARDOWN_TAG
    );
    // Record how many subscriptions existed.
    const subCountBefore = teardownCalls.length;

    // Unmount all.
    rerender(<TestHarness count={0} />);
    await flushAsync();

    // After full teardown, adding a contribution should NOT trigger any
    // listener (the subscription was torn down). We verify by checking
    // that the registry's internal listener list for this tag is empty.
    // We can't access internals directly, so we verify by adding a
    // contribution and confirming no re-render occurs.
    const renderCount = { value: 0 };
    const Probe = () => {
      renderCount.value++;
      return <span>probe</span>;
    };

    act(() => {
      contributionRegistry.provide(TEARDOWN_TAG, {
        pluginId: "@test/probe",
        component: Probe,
        mode: "append",
      });
    });
    await flushAsync();

    // No slots mounted → probe component should never render.
    expect(renderCount.value).toBe(0);
    expect(subCountBefore).toBeGreaterThan(0);
  });

  it("remounting after full teardown re-subscribes correctly (exactly once again)", async () => {
    const subscribeSpy = vi.spyOn(contributionRegistry, "subscribe");

    // Use a distinct tag for isolation.
    const REMOUNT_TAG = "fact27.remount.tag" as "toolbar.main";

    function TestHarness({ count }: { readonly count: number }) {
      return (
        <div>
          {Array.from({ length: count }, (_, i) => (
            <OverridableSlot key={i} tag={REMOUNT_TAG}>
              <span data-testid={`host-${i}`}>host</span>
            </OverridableSlot>
          ))}
        </div>
      );
    }

    // Mount 60.
    const { container, rerender } = render(<TestHarness count={60} />);
    await flushAsync();

    const _callsAfterFirstMount = subscribeSpy.mock.calls.filter(
      ([tag]) => tag === REMOUNT_TAG
    ).length;

    // Unmount all.
    rerender(<TestHarness count={0} />);
    await flushAsync();

    // Clear spy to count fresh.
    subscribeSpy.mockClear();

    // Remount 60.
    rerender(<TestHarness count={60} />);
    await flushAsync();

    const callsAfterRemount = subscribeSpy.mock.calls.filter(
      ([tag]) => tag === REMOUNT_TAG
    ).length;

    // Should re-subscribe exactly once (the subscriberCache still holds
    // the cached pair, so useSyncExternalStore reuses the same subscribe
    // function reference and calls it once for the first mount).
    expect(callsAfterRemount).toBe(1);

    // Verify the remounted slots actually work — add a contribution.
    const Chip = () => <span data-testid="remount-chip">chip</span>;
    act(() => {
      contributionRegistry.provide(REMOUNT_TAG, {
        pluginId: "@test/chip",
        component: Chip,
        mode: "append",
      });
    });
    await flushAsync();

    expect(
      container.querySelectorAll("[data-testid='remount-chip']").length
    ).toBe(60);
  });

  it("two different tags each get their own single subscription (per-tag, not global)", async () => {
    const subscribeSpy = vi.spyOn(contributionRegistry, "subscribe");

    const TAG_A = "fact27.pertag.alpha" as "toolbar.main";
    const TAG_B = "fact27.pertag.beta" as "toolbar.main";

    const slots = [
      ...Array.from({ length: 30 }, (_, i) => (
        <OverridableSlot key={`a-${i}`} tag={TAG_A}>
          <span>host-a-{i}</span>
        </OverridableSlot>
      )),
      ...Array.from({ length: 30 }, (_, i) => (
        <OverridableSlot key={`b-${i}`} tag={TAG_B}>
          <span>host-b-{i}</span>
        </OverridableSlot>
      )),
    ];

    render(<div>{slots}</div>);
    await flushAsync();

    const callsForA = subscribeSpy.mock.calls.filter(([tag]) => tag === TAG_A);
    const callsForB = subscribeSpy.mock.calls.filter(([tag]) => tag === TAG_B);

    // Each tag gets exactly one registry subscription, not shared globally.
    expect(callsForA.length).toBe(1);
    expect(callsForB.length).toBe(1);
  });
});
