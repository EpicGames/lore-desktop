// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

/**
 * @vitest-environment jsdom
 */
import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DebugDumpButton } from "./DebugDumpButton";
import { rootReducer } from "../state/store";

import type { IDebugDump } from "./createDebugDump";
import type { PropsWithChildren } from "react";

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

const captureDump = async (reuseLanes?: boolean): Promise<IDebugDump> => {
  render(
    <DebugDumpButton
      store={configureStore({ reducer: rootReducer })}
      reuseLanes={reuseLanes}
    />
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
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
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
