// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { LoreEventTag } from "@lore-vcs/sdk/types/enums";

import { getActiveFixture } from "./fixtures/registry.js";
import { send, sendComplete, sendEnd } from "./mockBridge";

import type { ILoreUserInfoCommandArgs } from "./mockBridge";

export const handleLoreUserInfo = (correlationId: string, args: string) => {
  const { users: mockUsers } = getActiveFixture();
  const parsedArgs: ILoreUserInfoCommandArgs = JSON.parse(
    args || "{}"
  ) as ILoreUserInfoCommandArgs;
  const { Ids } = parsedArgs;
  if (!Ids) {
    // Mock current user
    send(correlationId, {
      tag: LoreEventTag.AUTH_USER_INFO,
      tagName: "authUserInfo",
      data: Object.values(mockUsers)[0],
    });
  } else {
    for (const id of Ids) {
      send(correlationId, {
        tag: LoreEventTag.AUTH_USER_INFO,
        tagName: "authUserInfo",
        data: mockUsers[id],
      });
    }
  }

  sendComplete(correlationId);
  sendEnd(correlationId);
};
