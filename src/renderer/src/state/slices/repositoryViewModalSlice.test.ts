// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { sliceTester } from "@renderer/utils/sliceTester";

import reducer, {
  claimRepositoryViewModal,
  initialState,
  releaseRepositoryViewModal,
} from "./repositoryViewModalSlice";

describe("repositoryViewModalSlice", () => {
  const test = sliceTester(reducer);

  it("starts with no owner", () => {
    expect(initialState).toEqual({ ownerId: null });
  });

  it("claimRepositoryViewModal grants ownership when nobody owns it", () => {
    test(initialState, claimRepositoryViewModal("instance-a"), {
      ownerId: "instance-a",
    });
  });

  it("claimRepositoryViewModal is a no-op when another instance already owns it", () => {
    test({ ownerId: "instance-a" }, claimRepositoryViewModal("instance-b"), {
      ownerId: "instance-a",
    });
  });

  it("releaseRepositoryViewModal clears ownership when the caller is the current owner", () => {
    test({ ownerId: "instance-a" }, releaseRepositoryViewModal("instance-a"), {
      ownerId: null,
    });
  });

  it("releaseRepositoryViewModal is a no-op from a non-owner, so a stale release can't clobber a newer claim", () => {
    test({ ownerId: "instance-a" }, releaseRepositoryViewModal("instance-b"), {
      ownerId: "instance-a",
    });
  });
});
