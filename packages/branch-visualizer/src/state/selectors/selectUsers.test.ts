// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { configureStore } from "@reduxjs/toolkit";
import { describe, it, expect } from "vitest";

import { loreUserInfoEntry, setCurrentUserId } from "../slices/usersSlice";
import { rootReducer } from "../store";
import { selectCurrentUser } from "./selectUsers";

describe("selectCurrentUser", () => {
  const resultFunc = selectCurrentUser.resultFunc;

  it("should return null when currentUserId is null", () => {
    expect(resultFunc(undefined, null)).toBeNull();
  });

  it("should return null when currentUserId is set but user not in list", () => {
    expect(resultFunc(undefined, "user-2")).toBeNull();
  });

  it("should return the current user with id when found", () => {
    expect(resultFunc({ name: "John Doe" }, "user-1")).toEqual({
      id: "user-1",
      name: "John Doe",
    });
  });

  it("should preserve the resolution flag", () => {
    expect(
      resultFunc({ name: "John Doe", isUnresolved: true }, "user-1")
    ).toEqual({
      id: "user-1",
      name: "John Doe",
      isUnresolved: true,
    });
  });
});

describe("selectCurrentUser reference stability", () => {
  const makeStore = () => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setCurrentUserId({ id: "user-me", name: "Me" }));
    store.dispatch(loreUserInfoEntry({ id: "user-me", name: "Me" }));
    return store;
  };

  it("keeps the same reference when another user resolves", () => {
    const store = makeStore();

    const before = selectCurrentUser(store.getState());
    store.dispatch(loreUserInfoEntry({ id: "user-other", name: "Other" }));

    expect(selectCurrentUser(store.getState())).toBe(before);
  });

  it("returns a new reference when the current user's record changes", () => {
    const store = makeStore();

    const before = selectCurrentUser(store.getState());
    store.dispatch(loreUserInfoEntry({ id: "user-me", name: "Renamed" }));
    const after = selectCurrentUser(store.getState());

    expect(after).not.toBe(before);
    expect(after?.name).toBe("Renamed");
  });

  it("returns a new reference when the current user id changes", () => {
    const store = makeStore();
    store.dispatch(loreUserInfoEntry({ id: "user-other", name: "Other" }));

    const before = selectCurrentUser(store.getState());
    store.dispatch(setCurrentUserId({ id: "user-other", name: "Other" }));
    const after = selectCurrentUser(store.getState());

    expect(after).not.toBe(before);
    expect(after?.id).toBe("user-other");
  });
});
