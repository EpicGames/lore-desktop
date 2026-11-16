// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { filterRepositoriesByQuery } from "./filterRepositoriesByQuery";

import type { SliceRepository } from "@renderer/state/slices/repositoriesSlice";

function repo(repositoryName: string): SliceRepository {
  return { id: repositoryName, repositoryName } as SliceRepository;
}

const repos = [
  repo("Fortuna"),
  repo("fortress-tools"),
  repo("acme/Renderer"),
  repo("docs"),
];

describe("filterRepositoriesByQuery", () => {
  it("returns every repository for an empty or whitespace-only query", () => {
    expect(filterRepositoriesByQuery(repos, "")).toBe(repos);
    expect(filterRepositoriesByQuery(repos, "   ")).toBe(repos);
  });

  it("matches case-insensitively anywhere in the name", () => {
    expect(filterRepositoriesByQuery(repos, "FORT").map((r) => r.id)).toEqual([
      "Fortuna",
      "fortress-tools",
    ]);
    expect(filterRepositoriesByQuery(repos, "render").map((r) => r.id)).toEqual(
      ["acme/Renderer"]
    );
  });

  it("matches names that contain a slash", () => {
    expect(filterRepositoriesByQuery(repos, "acme/").map((r) => r.id)).toEqual([
      "acme/Renderer",
    ]);
  });

  it("ignores surrounding whitespace in the query", () => {
    expect(
      filterRepositoriesByQuery(repos, "  docs ").map((r) => r.id)
    ).toEqual(["docs"]);
  });

  it("returns nothing when no name matches", () => {
    expect(filterRepositoriesByQuery(repos, "zzz")).toEqual([]);
  });

  it("preserves the incoming order", () => {
    expect(filterRepositoriesByQuery(repos, "o").map((r) => r.id)).toEqual([
      "Fortuna",
      "fortress-tools",
      "docs",
    ]);
  });
});
