// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { HostNavScopes } from "../types";

describe("HostNavScopes", () => {
  it("exposes the repository-tabs scope", () => {
    expect(HostNavScopes.RepositoryTabs).toBe("repository-tabs");
  });
});
