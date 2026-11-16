// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import EventEmitter2 from "eventemitter2";

import { mockLorePlugin, mockTransport } from "../utils/mockBridge";

import type {
  IIpcProvider,
  IpcCallbackPayload,
  LoreCallbackPayload,
} from "../../types/types";
import type {
  MockPlatformPayload,
  SupportedLoreMethodNames,
} from "../utils/mockBridge";

const EDITOR_INIT_COMMAND = "init";

export class IpcProvider implements IIpcProvider {
  private eventEmitter: EventEmitter2;

  constructor() {
    this.eventEmitter = new EventEmitter2();
    mockTransport.connect((payload) => {
      this.eventEmitter.emit(payload.commandName, payload);
    });
    // Request language info (mirrors the host's init)
    this.send("init-request", EDITOR_INIT_COMMAND);
  }

  send(
    commandId: string,
    commandName: string,
    commandArgs: unknown = {}
  ): void {
    if (commandName === EDITOR_INIT_COMMAND) {
      // Simulate the editor responding with browser language/locale
      setTimeout(() => {
        this.eventEmitter.emit("platform:event", {
          id: commandId,
          commandName: "platform:event",
          event: {
            tagName: "languageChanged",
            data: {
              language: "en",
              locale: "en-US",
            },
          },
        });
      }, 0);
      return;
    }

    // To simulate async flow
    setTimeout(
      () =>
        mockLorePlugin.invoke(
          commandId,
          commandName as SupportedLoreMethodNames,
          JSON.stringify(commandArgs)
        ),
      0
    );
  }

  on(cb: (payload: IpcCallbackPayload) => void): void {
    this.eventEmitter.addListener(
      "lore:event",
      function commandsListener(
        this: { event: string },
        command: LoreCallbackPayload
      ) {
        cb({
          ...command,
          commandId: command.commandId,
          commandName: "lore:event",
          event: command.event,
        });
      }
    );

    this.eventEmitter.addListener(
      "platform:event",
      function platformEventListener(
        this: { event: string },
        command: MockPlatformPayload
      ) {
        cb({
          commandId: command.id,
          commandName: "platform:event",
          event: JSON.stringify(command.event),
        });
      }
    );
  }
}
