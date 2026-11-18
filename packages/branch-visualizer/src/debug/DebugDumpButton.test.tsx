// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import { LoreBranchLocation } from "@lore-vcs/sdk/types/enums";
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DebugDumpButton } from "./DebugDumpButton";
import { clearDebugState, setDebugViewport } from "./debugState";
import { loreBranchListEntry } from "../state/slices/branchesSlice";
import { loreRevisionHistoryBatch } from "../state/slices/revisionsSlice";
import { rootReducer } from "../state/store";

import type { IDebugDump } from "./createDebugDump";
import type { IRevisionMetadata } from "../state/actions/revisionHistory";
import type {
  LoreBranchListEntryEventData,
  LoreRevisionHistoryEntryEventData,
} from "@lore-vcs/sdk/types/events";
import type { PropsWithChildren, ReactNode } from "react";

// @epicgames/eds-react ships raw .css imports that vitest cannot resolve. Any
// themeVars path resolves to a colour string.
vi.mock("@epicgames/eds-react", () => {
  const themeVars: object = new Proxy(
    {},
    {
      get: (_target, key) =>
        key === Symbol.toPrimitive ? () => "#000" : themeVars,
    }
  );
  return {
    themeVars,
    Button: ({
      children,
      onClick,
    }: PropsWithChildren<{ onClick?: () => void }>) => (
      <button onClick={onClick}>{children}</button>
    ),
    Text: ({ children }: PropsWithChildren) => <span>{children}</span>,
  };
});

vi.mock("./captureConsole", () => ({
  DEBUG_DUMP_ENABLED: true,
  getCapturedLogs: () => ({ errors: [], warnings: [] }),
}));

const writeText = vi.fn<(text: string) => Promise<void>>();

const makeStoreWithMainBranch = () => {
  const store = configureStore({ reducer: rootReducer });
  store.dispatch(
    loreBranchListEntry({
      id: "b1",
      name: "main",
      category: "",
      latest: "r1",
      stack: [],
      creator: "user-1",
      created: 1000,
      isCurrent: true,
      location: LoreBranchLocation.REMOTE,
      archived: false,
    } as unknown as LoreBranchListEntryEventData)
  );
  store.dispatch(
    loreRevisionHistoryBatch({
      entries: [
        {
          event: {
            revision: "r1",
            revisionNumber: 1,
            parent: ["", ""],
          } as unknown as LoreRevisionHistoryEntryEventData,
          metadata: {
            branch: "b1",
            timestamp: 1000,
            "committed-by": "user-1",
          } as IRevisionMetadata,
          location: LoreBranchLocation.REMOTE,
        },
      ],
    })
  );
  return store;
};

const captureDump = async (
  reuseLanes?: boolean,
  store = configureStore({ reducer: rootReducer }),
  siblings: ReactNode = null
): Promise<IDebugDump> => {
  render(
    <>
      {siblings}
      <DebugDumpButton store={store} reuseLanes={reuseLanes} />
    </>
  );
  fireEvent.click(screen.getByText("Debug"));
  fireEvent.click(screen.getByText("Copy to Clipboard"));
  await waitFor(() => expect(writeText).toHaveBeenCalled());
  return JSON.parse(writeText.mock.calls[0][0]) as IDebugDump;
};

describe("DebugDumpButton", () => {
  beforeEach(() => {
    writeText.mockReset();
    writeText.mockResolvedValue();
    clearDebugState();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
  });

  it("lists the branch labels rendered in the DOM and reports none missing", async () => {
    const dump = await captureDump(
      false,
      makeStoreWithMainBranch(),
      <svg>
        <g data-branch-name="main" />
      </svg>
    );

    expect(dump.computed.renderedBranchLabels).toEqual(["main"]);
    expect(dump.diagnostics.branchesWithoutLabels).toEqual([]);
  });

  it("reports a branch with nodes whose label is not in the DOM", async () => {
    const dump = await captureDump(false, makeStoreWithMainBranch());

    expect(dump.computed.renderedBranchLabels).toEqual([]);
    expect(dump.diagnostics.branchesWithoutLabels).toEqual(["main"]);
  });

  it("records the viewport the graph registered", async () => {
    setDebugViewport({ x: 12, y: 34, scale: 2 }, { width: 800, height: 600 });

    const dump = await captureDump();

    expect(dump.viewport).toEqual({
      x: 12,
      y: 34,
      scale: 2,
      width: 800,
      height: 600,
    });
  });

  it("falls back to the window size when no graph registered a viewport", async () => {
    const dump = await captureDump();

    expect(dump.viewport).toEqual({
      x: 0,
      y: 0,
      scale: 1,
      width: window.innerWidth,
      height: window.innerHeight,
    });
  });

  it("records reuseLanes in the dump it captures", async () => {
    const dump = await captureDump(true);

    expect(dump.props.reuseLanes).toBe(true);
  });

  it("records reuseLanes as off by default", async () => {
    const dump = await captureDump();

    expect(dump.props.reuseLanes).toBe(false);
  });
});
