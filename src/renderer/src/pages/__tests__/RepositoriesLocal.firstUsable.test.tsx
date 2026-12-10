// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ReactNode } from "react";

const state = vi.hoisted(() => ({ list: {} as Record<string, unknown> }));

vi.mock("@renderer/state/hooks", () => ({
  useAppDispatch: () => () => {},
  useAppSelector: (selector: (s: unknown) => unknown) =>
    selector({
      repositories: { list: state.list },
      clone: { inFlight: {} },
      global: { showOrgAndPersonalSections: false },
      orgs: { organizations: null, currentUserOrgName: null },
    }),
}));
vi.mock("@renderer/state/selectors/personalNamespacesSelector", () => ({
  selectKnownPersonalNamespaces: () => [],
}));
vi.mock("redux-first-history", () => ({
  push: vi.fn(() => ({ type: "push" })),
}));
vi.mock("react-router-dom", () => ({
  useParams: () => ({}),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));
vi.mock("@renderer/components/RepositoriesSidebar", () => ({
  RepositoriesSidebar: () => null,
}));
vi.mock("@renderer/layouts/CenteredContentLayout", () => ({
  CenteredContentLayout: ({ children }: { children?: ReactNode }) =>
    children ?? null,
}));
vi.mock("@renderer/components/connected/LandingActionsConnected", () => ({
  LandingActionsConnected: () => null,
}));
vi.mock(
  "@renderer/components/connected/RepositoriesLocalActionsConnected",
  () => ({
    RepositoriesLocalActionsConnected: () => null,
  })
);

const mockRecordObservability = vi.fn();
let rafCallback: FrameRequestCallback | null = null;
let messageChannelPort1: MessagePort;
let messageChannelPort2: MessagePort;

const { RepositoriesLocal } = await import("../RepositoriesLocal");
const { resetFirstUsableForTests } =
  await import("@renderer/observability/markFirstUsable");

beforeEach(() => {
  window.api = {
    recordObservability: mockRecordObservability,
  } as unknown as typeof window.api;
  mockRecordObservability.mockClear();
  resetFirstUsableForTests();
  state.list = {};

  const mockPort1 = {
    postMessage: vi.fn(),
    onmessage: null as ((event: MessageEvent) => void) | null,
    close: vi.fn(),
  } as unknown as MessagePort;

  const mockPort2 = {
    postMessage: vi.fn((msg: unknown) => {
      if (mockPort1.onmessage) {
        mockPort1.onmessage({ data: msg } as unknown as MessageEvent);
      }
    }),
    onmessage: null as ((event: MessageEvent) => void) | null,
    close: vi.fn(),
  } as unknown as MessagePort;

  messageChannelPort1 = mockPort1;
  messageChannelPort2 = mockPort2;

  vi.useFakeTimers();

  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn((cb: FrameRequestCallback) => {
      rafCallback = cb;
      return 1;
    })
  );

  vi.stubGlobal(
    "MessageChannel",
    class {
      port1 = messageChannelPort1;
      port2 = messageChannelPort2;
    }
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  rafCallback = null;
});

describe("RepositoriesLocal — firstUsable", () => {
  it("sends firstUsable when the landing (empty) screen paints", async () => {
    state.list = {};
    render(<RepositoriesLocal />);

    await act(async () => {
      if (rafCallback) {
        rafCallback(0);
      }
      vi.advanceTimersByTime(0);
    });

    expect(mockRecordObservability).toHaveBeenCalledOnce();
    const call = mockRecordObservability.mock.calls[0][0];
    expect(call).toMatchObject({
      kind: "firstUsable",
      screen: "repositoryList",
    });
    expect(typeof call.at).toBe("number");
    expect(Number.isFinite(call.at)).toBe(true);
  });

  it("sends firstUsable when the repository list paints", async () => {
    state.list = {
      a: { id: "1", repositoryName: "Fortuna", repositoryPath: "/repos/a" },
    };
    render(<RepositoriesLocal />);

    await act(async () => {
      if (rafCallback) {
        rafCallback(0);
      }
      vi.advanceTimersByTime(0);
    });

    expect(mockRecordObservability).toHaveBeenCalledOnce();
    const call = mockRecordObservability.mock.calls[0][0];
    expect(call).toMatchObject({
      kind: "firstUsable",
      screen: "repositoryList",
    });
    expect(typeof call.at).toBe("number");
    expect(Number.isFinite(call.at)).toBe(true);
  });

  it("sends exactly one firstUsable per mount", async () => {
    state.list = {
      a: { id: "1", repositoryName: "Repo", repositoryPath: "/repos/a" },
    };
    const { rerender } = render(<RepositoriesLocal />);

    await act(async () => {
      if (rafCallback) {
        rafCallback(0);
      }
      vi.advanceTimersByTime(0);
    });

    expect(mockRecordObservability).toHaveBeenCalledOnce();

    state.list = {
      a: { id: "1", repositoryName: "Repo", repositoryPath: "/repos/a" },
      b: { id: "2", repositoryName: "Repo2", repositoryPath: "/repos/b" },
    };

    await act(async () => {
      rerender(<RepositoriesLocal />);
      vi.advanceTimersByTime(0);
    });

    expect(mockRecordObservability).toHaveBeenCalledOnce();
  });

  it("still sends firstUsable once when no frame runs, as in a hidden window", async () => {
    state.list = {};
    render(<RepositoriesLocal />);

    await act(async () => {
      vi.advanceTimersByTime(2000);
    });

    expect(rafCallback).not.toBeNull();
    expect(mockRecordObservability).toHaveBeenCalledOnce();
    expect(mockRecordObservability.mock.calls[0][0]).toMatchObject({
      kind: "firstUsable",
      screen: "repositoryList",
    });

    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(mockRecordObservability).toHaveBeenCalledOnce();
  });
});
