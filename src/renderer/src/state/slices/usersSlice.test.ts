// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { sliceTester } from "@renderer/utils/sliceTester";
import { ulid } from "ulid";

import reducer, { initialState, loreUserInfoEntry } from "./usersSlice";

import type { IInitialStateType } from "./usersSlice";
import type { UserInfoMetadata } from "../actions/loreUserInfo";
import type { LoreEventTag } from "@lore-vcs/sdk/types/enums";
import type { LoreEventTagLoreEventMap } from "@lore-vcs/sdk/types/events";
import type { CorrelatedEvent } from "@shared/invoke";

describe("usersSlice", () => {
  const test = sliceTester(reducer);

  it("adds a new user entry under repository / userId", () => {
    const payload = {
      metadata: {
        repositoryId: "repo-1",
      },
      event: {
        data: {
          id: "user-1",
          name: "User name here",
        },
      },
      commandId: ulid(),
    } as unknown as CorrelatedEvent<
      LoreEventTagLoreEventMap[LoreEventTag.AUTH_USER_INFO],
      UserInfoMetadata
    >;

    const action = loreUserInfoEntry(payload);

    test(initialState, action, {
      list: {
        "repo-1": {
          "user-1": {
            name: "User name here",
          },
        },
      },
    });
  });

  it("merges into existing repository map and overwrites user entry for same id", () => {
    const state = {
      list: {
        "repo-1": {
          "user-1": { name: "Old Name" },
        },
      },
    } as unknown as IInitialStateType;

    const payload = {
      metadata: {
        repositoryId: "repo-1",
      },
      event: {
        data: {
          id: "user-1",
          name: "New Name",
        },
      },
      commandId: ulid(),
    } as unknown as CorrelatedEvent<
      LoreEventTagLoreEventMap[LoreEventTag.AUTH_USER_INFO],
      UserInfoMetadata
    >;

    const action = loreUserInfoEntry(payload);

    test(state, action, {
      list: {
        "repo-1": {
          "user-1": { name: "New Name" },
        },
      },
    });
  });
});
