// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import {
  type CommandCallOptions,
  type LogLevel,
  type PluginBridge as SdkPluginBridge,
  type StreamCallbacks,
  type StreamHandle,
  promisifyCommandRun,
} from "@lore-vcs/desktop-plugins-sdk";

import { createBridge as sharedCreateBridge } from "./bridge/createBridge";
import { emitPluginLog } from "./logSanitizer";
import { streamRendererHostCommand } from "./rendererHostCommandClient";
import {
  findMainDomainCommand,
  runMainDomainCommand,
} from "./runMainDomainCommand";

import type { CommandsTransport } from "./bridge/commandsNamespace";
import type { DataTransport } from "./bridge/dataNamespace";
import type {
  EventsTransport,
  PluginEventsExt,
} from "./bridge/eventsNamespace";
import type { LogTransport } from "./bridge/logNamespace";
import type { MainCommandHost } from "./domains/defineMainDomain";
import type { EventDispatcher } from "./eventDispatcher";
import type { PluginChannelHandle } from "./pluginChannel";
import type { AccessGate } from "@shared/plugins/accessGate";

// One instance per plugin, lifecycle tied to the plugin's
// activate/deactivate pair. Identity (pluginId) and access grants are
// sealed at construction so the SDK cannot forge them.
export type PluginBridge = SdkPluginBridge;

export interface BridgeDeps {
  pluginId: string;
  // Lazy accessor: returns null before the plugin is activated (Phase B).
  // Every gate-checked operation resolves through this at call time so the
  // bridge can be constructed during Phase A (module load + register) before
  // the access gate exists.
  getGate: () => AccessGate | null;
  dispatcher: EventDispatcher;
  // Main-side data factory. When provided, bridge.data is backed by IPC
  // to the renderer's label registry. When omitted the data stub throws
  // on use (renderer bridge overrides it).
  createDataForPlugin?: (pluginId: string, gate: AccessGate) => DataTransport;
  // Lazy channel accessor, mirroring getGate: returns null before Phase B
  // allocates the channel. Phase A constructs the bridge without a channel;
  // Phase B sets the channel via setChannel() before calling activate().
  // This avoids eagerly allocating a PluginChannelHandle for plugins that
  // never activate.
  getChannel?: () => PluginChannelHandle | undefined;
}

export function createBridge(deps: BridgeDeps): PluginBridge {
  const { pluginId, getGate, dispatcher } = deps;

  // Resolves the gate at call time. No gate means no authorization right now:
  // either not minted yet (Phase A in progress) or removed by disable,
  // retire or shutdown. The bridge cannot tell which, so the message says both.
  function requireGate(operation: string): AccessGate {
    const gate = getGate();
    if (!gate) {
      throw new Error(
        `[${pluginId}] plugin is not active; ${operation} requires an active plugin — ` +
          `granted APIs are unavailable before activation and after the plugin is disabled or unloaded`
      );
    }
    return gate;
  }

  const logTransport: LogTransport = {
    emit: (level: LogLevel, args: readonly unknown[]) => {
      emitPluginLog(pluginId, level, args);
    },
  };

  const getChannel = deps.getChannel;

  // Shared routing core: starts a callback-based run for the given command
  // key. Both `stream` and `call` delegate here; the returned cancel handle
  // is the only way to abort the underlying executor.
  function startRun(
    key: string,
    args: unknown,
    cbs: {
      next(value: unknown): void;
      error(err: Error): void;
      complete(): void;
    }
  ): { cancel(): void } {
    // 1. Main-domain command
    const mainCmd = findMainDomainCommand(key);
    if (mainCmd) {
      try {
        requireGate("commands.call").check("call", key);
      } catch (err) {
        cbs.error(err as Error);
        return { cancel: () => {} };
      }
      // TODO: thread real main services (ref 22987)
      const host: MainCommandHost = {};
      return runMainDomainCommand(mainCmd, host, args, cbs);
    }

    const channel = getChannel?.();

    // 2. Own plugin command
    if (key.startsWith(`plugin:${pluginId}/`)) {
      if (!channel) {
        cbs.error(new Error(`[plugins] channel not attached for ${pluginId}`));
        return { cancel: () => {} };
      }
      return channel.callOwnCommand(key, args, cbs);
    }

    // 3. Foreign plugin command
    if (key.startsWith("plugin:")) {
      if (!channel) {
        cbs.error(new Error(`[plugins] channel not attached for ${pluginId}`));
        return { cancel: () => {} };
      }
      return channel.callForeignCommand(key, args, cbs);
    }

    // 4. Renderer-domain command (bare key): gate-check before streaming.
    try {
      requireGate("commands.call").check("call", key);
    } catch (err) {
      cbs.error(err as Error);
      return { cancel: () => {} };
    }
    return streamRendererHostCommand(key, args, cbs, pluginId);
  }

  // Wraps startRun into a StreamHandle: awaitable (resolve on complete,
  // reject on error, resolve on cancel), with caller callbacks delivered
  // after internal settlement.
  function makeStreamHandle(
    key: string,
    args: unknown,
    cbs?: StreamCallbacks<unknown>
  ): StreamHandle {
    let resolveFn!: () => void;
    let rejectFn!: (err: Error) => void;
    let cancelled = false;

    // Swallow rejections on the internal promise so an un-awaited erroring
    // handle doesn't trigger an unhandled-rejection crash.
    const promise = new Promise<void>((resolve, reject) => {
      resolveFn = resolve;
      rejectFn = reject;
    });
    promise.catch(() => {});

    const run = startRun(key, args, {
      next(value) {
        if (!cancelled) cbs?.next?.(value);
      },
      error(err) {
        rejectFn(err);
        if (!cancelled) cbs?.error?.(err);
      },
      complete() {
        resolveFn();
        if (!cancelled) cbs?.complete?.();
      },
    });

    return {
      cancel() {
        cancelled = true;
        run.cancel();
        resolveFn();
      },
      then: promise.then.bind(promise),
    };
  }

  // Unverifiable casts below: command results and event payloads reach the
  // transport as unknown from the router and dispatcher; the caller's type
  // comes from the HostCommands / HostEvents contract it named.
  const commandsTransport: CommandsTransport = {
    stream<I>(
      key: string,
      args: unknown,
      cbs?: StreamCallbacks<I>
    ): StreamHandle {
      return makeStreamHandle(key, args, cbs);
    },
    call<R>(key: string, args: unknown, opts?: CommandCallOptions): Promise<R> {
      return promisifyCommandRun(
        (cbs) => startRun(key, args, cbs),
        opts
      ) as Promise<R>;
    },
  };

  const eventsTransport: EventsTransport = {
    subscribe<P>(eventType: string, handler: (payloads: P[]) => void) {
      const gate = requireGate("events.on");
      return dispatcher.subscribe(
        pluginId,
        gate,
        eventType,
        handler as (payloads: unknown[]) => void
      );
    },
  };

  // Wrap the data factory with a gate proxy so createDataForPlugin can keep
  // its concrete AccessGate signature while the actual gate is resolved
  // lazily at data.get() / data.on() call time.
  const gateProxy: AccessGate = {
    check(verb, key) {
      requireGate(`data.${verb}`).check(verb, key);
    },
  };
  const dataForPlugin = deps.createDataForPlugin
    ? deps.createDataForPlugin(pluginId, gateProxy)
    : undefined;

  // Wrap the channel's events transport lazily so the bridge can be
  // constructed during Phase A (before any channel exists). The ext
  // delegates to getChannel() at call time — same pattern as getGate.
  const lazyPluginEventsExt: PluginEventsExt | undefined = getChannel
    ? {
        on(fullKey, cb) {
          const ch = getChannel();
          if (!ch) {
            throw new Error(
              `[plugins] events.on transport is not attached (pluginId=${pluginId})`
            );
          }
          return ch.events.on(fullKey, cb);
        },
        emit(key, payload) {
          const ch = getChannel();
          if (!ch) {
            throw new Error(
              `[plugins] events.emit transport is not attached (pluginId=${pluginId})`
            );
          }
          ch.events.emit(key, payload);
        },
      }
    : undefined;

  return sharedCreateBridge({
    pluginId,
    log: logTransport,
    commands: commandsTransport,
    events: eventsTransport,
    dataForPlugin,
    pluginEventsExt: lazyPluginEventsExt,
  });
}
