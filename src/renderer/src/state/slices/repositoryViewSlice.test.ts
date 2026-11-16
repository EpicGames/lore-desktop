// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { sliceTester, type Tester } from "@renderer/utils/sliceTester";
import { describe, beforeEach, it } from "vitest";

import reducer, {
  clearRepositoryView,
  initialState,
  setRepositoryView,
  type RepositoryViewState,
} from "./repositoryViewSlice";

let tester: Tester<RepositoryViewState>;
beforeEach(() => {
  tester = sliceTester(reducer);
});

describe("repositoryViewSlice", () => {
  it("sets a repository's view", () => {
    tester(
      initialState,
      setRepositoryView({
        repositoryHash: "hash-1",
        view: {
          kind: "named",
          name: "gameplay-weapons.view",
          rules: ["/Engine"],
        },
      }),
      {
        byRepositoryPath: {
          "hash-1": {
            kind: "named",
            name: "gameplay-weapons.view",
            rules: ["/Engine"],
          },
        },
      }
    );
  });

  it("overwrites an existing entry for the same repository", () => {
    const seeded: RepositoryViewState = {
      byRepositoryPath: {
        "hash-1": { kind: "whole", name: null, rules: [] },
      },
    };

    tester(
      seeded,
      setRepositoryView({
        repositoryHash: "hash-1",
        view: {
          kind: "custom",
          name: null,
          rules: ["/Engine", "!/Engine/Source"],
        },
      }),
      {
        byRepositoryPath: {
          "hash-1": {
            kind: "custom",
            name: null,
            rules: ["/Engine", "!/Engine/Source"],
          },
        },
      }
    );
  });

  it("leaves other repositories' entries untouched", () => {
    const seeded: RepositoryViewState = {
      byRepositoryPath: {
        "hash-1": { kind: "whole", name: null, rules: [] },
      },
    };

    tester(
      seeded,
      setRepositoryView({
        repositoryHash: "hash-2",
        view: { kind: "whole", name: null, rules: [] },
      }),
      {
        byRepositoryPath: {
          "hash-1": { kind: "whole", name: null, rules: [] },
          "hash-2": { kind: "whole", name: null, rules: [] },
        },
      }
    );
  });

  it("clears a repository's view", () => {
    const seeded: RepositoryViewState = {
      byRepositoryPath: {
        "hash-1": { kind: "whole", name: null, rules: [] },
        "hash-2": { kind: "custom", name: null, rules: ["/Engine"] },
      },
    };

    tester(seeded, clearRepositoryView("hash-1"), {
      byRepositoryPath: {
        "hash-2": { kind: "custom", name: null, rules: ["/Engine"] },
      },
    });
  });

  it("treats a hash named like an Object.prototype property as an ordinary key", () => {
    tester(
      initialState,
      setRepositoryView({
        repositoryHash: "constructor",
        view: { kind: "whole", name: null, rules: [] },
      }),
      {
        byRepositoryPath: {
          constructor: { kind: "whole", name: null, rules: [] },
        },
      }
    );
  });

  // Different local clones of the same repo share a repositoryId but hash
  // to different paths — the key here must be the path hash, not the id,
  // or applying a view in one clone leaks into another. This slice has no
  // way to express "same id, different path" on its own;
  // repositoryViewSelector.test.ts covers the call-site contract.
  it("keys entries by the caller-supplied hash, independent of any shared repository id", () => {
    tester(
      initialState,
      setRepositoryView({
        repositoryHash: "clone-a-hash",
        view: { kind: "custom", name: null, rules: ["/Engine"] },
      }),
      {
        byRepositoryPath: {
          "clone-a-hash": { kind: "custom", name: null, rules: ["/Engine"] },
        },
      }
    );
  });
});
