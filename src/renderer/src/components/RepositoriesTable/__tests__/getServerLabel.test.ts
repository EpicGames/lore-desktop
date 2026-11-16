// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";

import { getServerLabel } from "../RepositoryRowContent";

import type { RemoteServer } from "@shared/remoteServer";

const servers: RemoteServer[] = [
  { name: "Prod", url: "https://prod.example.com" } as RemoteServer,
];

describe("getServerLabel", () => {
  it("returns the matching server name by hostname", () => {
    expect(getServerLabel("https://prod.example.com/org/repo", servers)).toBe(
      "Prod"
    );
  });

  it("returns 'Other' for a remote repo with no matching server", () => {
    expect(getServerLabel("https://unknown.example.com", servers)).toBe(
      "Other"
    );
  });
  it("returns 'Local' when there is no server url (legacy local repo)", () => {
    expect(getServerLabel(null, servers)).toBe("Local");
  });
  it("returns 'Personal' for a local-only repo, regardless of server url", () => {
    expect(getServerLabel(null, servers, true)).toBe("Personal");
    expect(getServerLabel("https://prod.example.com", servers, true)).toBe(
      "Personal"
    );
  });
});
