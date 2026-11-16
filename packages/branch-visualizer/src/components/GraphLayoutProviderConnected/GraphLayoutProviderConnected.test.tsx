// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import { configureStore } from "@reduxjs/toolkit";
import { render } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GraphLayoutProviderConnected } from "./GraphLayoutProviderConnected";
import { rootReducer } from "../../state/store";
import { useStableGraphLayout } from "../../utils/hooks/useStableGraphLayout";

vi.mock("../../utils/hooks/useStableGraphLayout", () => ({
  useStableGraphLayout: vi.fn(() => ({
    nodes: {},
    edges: [],
    branchLanes: {},
    archiveIcons: [],
    branches: [],
  })),
}));

const lastReuseLanesArg = () => {
  const calls = vi.mocked(useStableGraphLayout).mock.calls;
  return calls[calls.length - 1]?.[8];
};

const renderProvider = (reuseLanes?: boolean) =>
  render(
    <Provider store={configureStore({ reducer: rootReducer })}>
      <GraphLayoutProviderConnected reuseLanes={reuseLanes}>
        <div />
      </GraphLayoutProviderConnected>
    </Provider>
  );

describe("GraphLayoutProviderConnected", () => {
  beforeEach(() => {
    vi.mocked(useStableGraphLayout).mockClear();
  });

  it("passes reuseLanes through to the layout hook", () => {
    renderProvider(true);

    expect(lastReuseLanesArg()).toBe(true);
  });

  it("leaves lanes unpacked when reuseLanes is omitted", () => {
    renderProvider();

    expect(lastReuseLanesArg()).toBe(false);
  });
});
