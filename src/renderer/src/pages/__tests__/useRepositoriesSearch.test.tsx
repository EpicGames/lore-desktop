// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useRepositoriesSearch } from "../repositoriesShared";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

function repo(repositoryName: string): SliceRepository {
  return { id: repositoryName, repositoryName } as SliceRepository;
}

const repos = [repo("alpha"), repo("beta"), repo("alphabet")];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useRepositoriesSearch", () => {
  it("lists every repository before anything is typed", () => {
    const { result } = renderHook(() => useRepositoriesSearch(repos));

    expect(result.current.searchValue).toBe("");
    expect(result.current.searchedRepos).toBe(repos);
  });

  it("shows the typed value immediately but filters only after the debounce", () => {
    const { result } = renderHook(() => useRepositoriesSearch(repos));

    act(() => result.current.handleSearchChange("alpha"));

    expect(result.current.searchValue).toBe("alpha");
    expect(result.current.searchQuery).toBe("");
    expect(result.current.searchedRepos).toHaveLength(3);

    act(() => vi.advanceTimersByTime(300));

    expect(result.current.searchQuery).toBe("alpha");
    expect(result.current.searchedRepos.map((r) => r.id)).toEqual([
      "alpha",
      "alphabet",
    ]);
  });

  it("applies only the last value typed within the debounce window", () => {
    const { result } = renderHook(() => useRepositoriesSearch(repos));

    act(() => result.current.handleSearchChange("a"));
    act(() => vi.advanceTimersByTime(200));
    act(() => result.current.handleSearchChange("beta"));
    act(() => vi.advanceTimersByTime(200));

    expect(result.current.searchQuery).toBe("");

    act(() => vi.advanceTimersByTime(100));

    expect(result.current.searchQuery).toBe("beta");
    expect(result.current.searchedRepos.map((r) => r.id)).toEqual(["beta"]);
  });

  it("restores the full list when the search is cleared", () => {
    const { result } = renderHook(() => useRepositoriesSearch(repos));

    act(() => result.current.handleSearchChange("beta"));
    act(() => vi.advanceTimersByTime(300));
    act(() => result.current.handleSearchChange(""));
    act(() => vi.advanceTimersByTime(300));

    expect(result.current.searchValue).toBe("");
    expect(result.current.searchedRepos).toBe(repos);
  });

  it("clears instantly, without waiting out the debounce", () => {
    const { result } = renderHook(() => useRepositoriesSearch(repos));

    act(() => result.current.handleSearchChange("beta"));
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.searchedRepos).toHaveLength(1);

    act(() => result.current.handleSearchClear());

    expect(result.current.searchValue).toBe("");
    expect(result.current.searchedRepos).toBe(repos);
  });

  it("does not let a pending keystroke land after a clear", () => {
    const { result } = renderHook(() => useRepositoriesSearch(repos));

    act(() => result.current.handleSearchChange("beta"));
    act(() => result.current.handleSearchClear());
    act(() => vi.advanceTimersByTime(300));

    expect(result.current.searchQuery).toBe("");
    expect(result.current.searchedRepos).toBe(repos);
  });

  it("filters on the trimmed query", () => {
    const { result } = renderHook(() => useRepositoriesSearch(repos));

    act(() => result.current.handleSearchChange("  beta  "));
    act(() => vi.advanceTimersByTime(300));

    expect(result.current.searchValue).toBe("  beta  ");
    expect(result.current.searchQuery).toBe("beta");
    expect(result.current.searchedRepos.map((r) => r.id)).toEqual(["beta"]);
  });

  it("drops the search when the list it belongs to is swapped out", () => {
    const { result, rerender } = renderHook(
      ({ key }) => useRepositoriesSearch(repos, key),
      { initialProps: { key: "server-a" } }
    );

    act(() => result.current.handleSearchChange("beta"));
    act(() => vi.advanceTimersByTime(300));
    expect(result.current.searchedRepos).toHaveLength(1);

    rerender({ key: "server-b" });

    expect(result.current.searchValue).toBe("");
    expect(result.current.searchedRepos).toBe(repos);
  });

  it("re-filters when the incoming list changes", () => {
    const { result, rerender } = renderHook(
      ({ list }) => useRepositoriesSearch(list),
      { initialProps: { list: repos } }
    );

    act(() => result.current.handleSearchChange("alpha"));
    act(() => vi.advanceTimersByTime(300));

    rerender({ list: [...repos, repo("alphanumeric")] });

    expect(result.current.searchedRepos.map((r) => r.id)).toEqual([
      "alpha",
      "alphabet",
      "alphanumeric",
    ]);
  });
});
