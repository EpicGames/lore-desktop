// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  repositoryId: undefined as string | undefined,
}));

vi.mock("@renderer/state/selectors/lastLoadedRepositorySelector", () => ({
  lastLoadedRepositoryIdSelector: () => state.repositoryId,
}));
vi.mock("../../../state/hooks", () => ({
  useAppSelector: (selector: (s: unknown) => unknown) => selector({}),
}));
vi.mock("react-router-dom", () => ({
  Navigate: ({ to }: { to: string }) => <div data-testid="redirect">{to}</div>,
}));

const { ValidatedRepoRouteConnected } =
  await import("./ValidatedRepoRouteConnected");

describe("ValidatedRepoRouteConnected", () => {
  it("renders children synchronously once a repository is loaded", () => {
    state.repositoryId = "repo-id";
    render(
      <ValidatedRepoRouteConnected>
        <div data-testid="child" />
      </ValidatedRepoRouteConnected>
    );

    expect(screen.getByTestId("child")).toBeTruthy();
    expect(screen.queryByTestId("redirect")).toBeNull();
  });

  it("redirects without rendering children when no repository is loaded", () => {
    state.repositoryId = undefined;
    render(
      <ValidatedRepoRouteConnected>
        <div data-testid="child" />
      </ValidatedRepoRouteConnected>
    );

    expect(screen.queryByTestId("child")).toBeNull();
    expect(screen.getByTestId("redirect")).toBeTruthy();
  });
});
