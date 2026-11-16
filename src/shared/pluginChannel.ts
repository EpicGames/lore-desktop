// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Wire format for the per-plugin channel riding PLUGIN_MESSAGE_TO_MAIN /
// PLUGIN_MESSAGE_TO_RENDERER. Carries plugin events and streaming command
// responses with cancellation support.

export type PluginChannelMessage =
  // Plugin-emitted occurrence. `key` is always fully prefixed
  // (`plugin:<id>/<key>`) by the host-side facade before it hits the wire.
  | { kind: "event"; key: string; payload: unknown }
  // Command invocation (caller -> executor). `key` is the full command key
  // (e.g., `plugin:@my-org/my-plugin/getCount` or host domain key).
  | { kind: "call"; callId: string; key: string; args: unknown }
  // Command emission (executor -> caller). Promise-returning impls emit once;
  // AsyncIterable impls emit once per item.
  | { kind: "call-next"; callId: string; value: unknown }
  // Command error (executor -> caller). Terminates the stream.
  | { kind: "call-error"; callId: string; error: string }
  // Command completion (executor -> caller). Terminates the stream.
  | { kind: "call-complete"; callId: string }
  // Cancellation request (caller -> executor). Aborts the impl's AbortSignal.
  | { kind: "call-cancel"; callId: string }
  // Foreign plugin-event subscription (renderer → main). Main authorizes
  // via the subscriber's gate and registers for fan-out on emit.
  | { kind: "event-subscribe"; key: string }
  // Foreign plugin-event unsubscription (renderer → main).
  | { kind: "event-unsubscribe"; key: string }
  // One-shot read of a plugin-owned data key (renderer → main). Main
  // resolves via the pluginDataRegistry and replies with data-next.
  | { kind: "data-get"; callId: string; key: string }
  // Plugin-data subscription (renderer → main). Main authorizes via the
  // subscriber's gate and registers for registry-driven fan-out on set.
  | { kind: "data-subscribe"; subId: string; key: string }
  // Plugin-data unsubscription (renderer → main).
  | { kind: "data-unsubscribe"; subId: string }
  // Plugin-data value delivery (main → renderer). Carries the current
  // value for a data-get reply or a subscription update.
  | { kind: "data-next"; callId: string; value: unknown; exposed: boolean }
  // Plugin-data subscription value delivery (main → renderer). Separate
  // from data-next so the renderer can correlate by subId.
  | { kind: "data-sub-next"; subId: string; value: unknown }
  // Plugin-data subscription termination (main → renderer). Sent when the
  // plugin owning the subscribed key deactivates. Distinct from a value
  // update so subscribers can tell "the source went away" apart from "the
  // value became undefined". `reason` is always a non-empty string.
  | { kind: "data-sub-end"; subId: string; reason: string }
  // --- Reverse-direction data verbs (main → renderer → main) ---
  // Main-side plugin subscribes to a renderer-owned data key. The renderer
  // subscribes to its local registry and pushes values back via
  // rdata-sub-next. Symmetric with data-subscribe but flows in reverse.
  | { kind: "rdata-subscribe"; subId: string; key: string }
  // Main-side plugin unsubscribes from a renderer-owned data key.
  | { kind: "rdata-unsubscribe"; subId: string }
  // Renderer delivers a value update for a reverse subscription.
  | { kind: "rdata-sub-next"; subId: string; value: unknown }
  // Renderer signals that the subscribed key's owner deactivated.
  | { kind: "rdata-sub-end"; subId: string; reason: string }
  // One-shot read of a renderer-owned data key (main → renderer → main).
  // The renderer resolves via its local registry and replies with rdata-get-reply.
  | { kind: "rdata-get"; callId: string; key: string }
  // Reply to rdata-get with the current value.
  | {
      kind: "rdata-get-reply";
      callId: string;
      value: unknown;
      exposed: boolean;
    };

export interface PluginChannelEnvelope {
  pluginId: string;
  message: PluginChannelMessage;
}
