// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import usersSlice, {
  initialState,
  setCurrentUserId,
  loreUserInfoEntry,
} from "./usersSlice";
import { sliceTester } from "../../utils/sliceTester";

import type { IInitialStateType } from "./usersSlice";
import type { Tester, SliceTester } from "../../utils/sliceTester";
import type { LoreAuthUserInfoEventData } from "@lore-vcs/sdk/types/events";

const createMockUserInfoEvent = (
  overrides: Partial<LoreAuthUserInfoEventData> = {}
): LoreAuthUserInfoEventData => ({
  id: "user-id-1",
  name: "Test User",
  ...overrides,
});

describe("usersSlice", () => {
  let usersSliceTester: Tester<IInitialStateType>;

  beforeAll(() => {
    usersSliceTester = (sliceTester as SliceTester<IInitialStateType>)(
      usersSlice
    );
  });

  describe("loreUserInfoEntry", () => {
    it("Should add user to the list", () => {
      const event = createMockUserInfoEvent({
        id: "user-1",
        name: "John Doe",
      });

      usersSliceTester(initialState, loreUserInfoEntry(event), {
        ...initialState,
        list: {
          "user-1": { name: "John Doe" },
        },
      });
    });

    it("Should add multiple users to the list", () => {
      const stateWithUser: IInitialStateType = {
        ...initialState,
        list: {
          "user-1": { name: "John Doe" },
        },
      };

      const event = createMockUserInfoEvent({
        id: "user-2",
        name: "Jane Smith",
      });

      usersSliceTester(stateWithUser, loreUserInfoEntry(event), {
        ...initialState,
        list: {
          "user-1": { name: "John Doe" },
          "user-2": { name: "Jane Smith" },
        },
      });
    });

    it("Should overwrite existing user with same id", () => {
      const stateWithUser: IInitialStateType = {
        ...initialState,
        list: {
          "user-1": { name: "Old Name" },
        },
      };

      const event = createMockUserInfoEvent({
        id: "user-1",
        name: "New Name",
      });

      usersSliceTester(stateWithUser, loreUserInfoEntry(event), {
        ...initialState,
        list: {
          "user-1": { name: "New Name" },
        },
      });
    });
  });

  describe("setCurrentUserId", () => {
    it("Should set current user id from event", () => {
      const event = createMockUserInfoEvent({
        id: "current-user-id",
        name: "Current User",
      });

      usersSliceTester(initialState, setCurrentUserId(event), {
        ...initialState,
        currentUserId: "current-user-id",
      });
    });

    it("Should not set current user id when event id is empty", () => {
      const event = createMockUserInfoEvent({
        id: "",
        name: "User",
      });

      usersSliceTester(initialState, setCurrentUserId(event), {
        ...initialState,
        currentUserId: null,
      });
    });

    it("Should update current user id when already set", () => {
      const stateWithCurrentUser: IInitialStateType = {
        ...initialState,
        currentUserId: "old-user-id",
      };

      const event = createMockUserInfoEvent({
        id: "new-user-id",
        name: "New User",
      });

      usersSliceTester(stateWithCurrentUser, setCurrentUserId(event), {
        ...initialState,
        currentUserId: "new-user-id",
      });
    });
  });

  describe("user ids that match Object.prototype members", () => {
    it("Should start with a list that does not inherit Object.prototype members", () => {
      const state = usersSlice(undefined, { type: "@@INIT" });

      expect(state.list["toString"]).toBeUndefined();
      expect(state.list["constructor"]).toBeUndefined();
    });

    it("Should store a user whose id is __proto__ as an own entry", () => {
      const state = usersSlice(
        undefined,
        loreUserInfoEntry(createMockUserInfoEvent({ id: "__proto__" }))
      );

      expect(Object.keys(state.list)).toEqual(["__proto__"]);
      expect(state.list["__proto__"]).toEqual({
        name: "Test User",
        isUnresolved: undefined,
      });
      expect(Object.getPrototypeOf(state.list)).toBeNull();
    });
  });
});
