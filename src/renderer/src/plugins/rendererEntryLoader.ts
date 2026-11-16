// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Imports and registers renderer entries: every installed plugin's at
// boot, and a single plugin's entry again on a post-boot reload.
// Each plugin is isolated: a broken import, failed brand check, or
// throwing register() is logged and skipped without affecting the rest.
// A post-boot push stages its registration (opts.staged) so a rebuild that
// fails any of those steps leaves the previous bundle's contributions mounted.

import {
  HostNavScopes,
  TargetableHostTabs,
} from "@lore-vcs/desktop-plugins-sdk";
import { isPluginRendererEntry } from "@lore-vcs/desktop-plugins-sdk/renderer";
import { ipcEvent } from "@shared/ipcEvents";

import { contributionRegistry } from "./contributionRegistry";
import { getPluginPath } from "./pluginPathRegistry";
import { storeEntry, takePendingActivation } from "./rendererEntryRegistry";
import { resolvePluginEntryUrl } from "../components/plugins/resolvePluginEntryUrl";

import type { ContributionEntry } from "./contributionRegistry";
import type {
  Disposable,
  HostNavScopeName,
  HostSlotPropsMap,
  LogLevel,
  PageNav,
  PluginBridge,
  PluginContract,
  PluginSource,
  PluginTrust,
  SlotMode,
} from "@lore-vcs/desktop-plugins-sdk";
import type {
  PluginRendererEntry,
  RendererRegistrar,
} from "@lore-vcs/desktop-plugins-sdk/renderer";
import type {
  PluginRendererEntryRegisteredPayload,
  PluginRendererErrorPayload,
  PluginRendererErrorStage,
} from "@shared/plugins/pluginManagementIpc";

// Main stores the message on the plugin record so the Plugins screen can
// show why a renderer entry is missing; the console line stays for devs.
// Message only — a stack would leak host paths into user-facing copy.
const stageLabel: Record<PluginRendererErrorStage, string> = {
  import: "import",
  "brand-check": "brand check",
  register: "register()",
};

function reportRendererError(
  pluginId: string,
  stage: PluginRendererErrorStage,
  error: unknown
): void {
  const message = error instanceof Error ? error.message : String(error);
  console.warn(
    `[plugins] renderer entry ${stageLabel[stage]} failed pluginId=${pluginId}:`,
    message
  );
  window.electron.ipcRenderer.send(ipcEvent.PLUGIN_RENDERER_ERROR, {
    pluginId,
    stage,
    message,
  } satisfies PluginRendererErrorPayload);
}

export interface InstalledPluginEntry {
  pluginId: string;
  access: readonly string[];
  renderer?: string;
}

// Ceiling per dynamic import. Boot awaits this, so the value is the longest
// the window can stay blank because of one hung plugin.
//
// NOTE: import() cannot be cancelled. A timed-out module still finishes
// loading and runs its top-level code; only register() is skipped. The
// timeout prevents the loader from *waiting* indefinitely, but does not
// prevent side-effects from the module's top-level scope.
const IMPORT_TIMEOUT_MS = 5_000;

// Returned from provide() guard clauses where registration was rejected.
const NOOP_DISPOSABLE = Object.freeze({
  dispose() {
    /* rejected */
  },
});

// Valid nav.scope values, derived from the SDK's HostNavScopes constant.
// Used to reject typo'd scopes at registration time rather than silently
// indexing the page under a scope no selector ever queries.
const VALID_NAV_SCOPES = new Set<string>(Object.values(HostNavScopes));

// Valid nav.contributesTo values, derived from the SDK's TargetableHostTabs
// constant. Same rationale as VALID_NAV_SCOPES: a typo'd target silently
// indexes the page under a tab no selector ever queries, so the page simply
// never appears. TargetableHostTabs' own doc comment claims "the parser
// validates against this allow-list" — that was true while pages were
// manifest-declared, and stopped being true when pages moved to renderer
// register(). This restores the check on the live path.
const VALID_CONTRIBUTES_TO = new Set<string>(Object.values(TargetableHostTabs));

export type DynamicImportFn = (url: string) => Promise<unknown>;

// Races import() against a timeout, clearing the timer on either outcome
// so no leaked handles survive after settlement.
function timedImport(url: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      reject(new Error(`import timed out after ${IMPORT_TIMEOUT_MS}ms`));
    }, IMPORT_TIMEOUT_MS);

    import(/* @vite-ignore */ url).then(
      (mod) => {
        if (!settled) {
          clearTimeout(timer);
          resolve(mod);
        }
      },
      (err) => {
        if (!settled) {
          clearTimeout(timer);
          reject(err);
        }
      }
    );
  });
}

// Runtime mirror of HostSlotMeta. The SDK constrains tag and mode at
// compile time, but a plugin is JS at runtime and can pass anything.
// This lookup lets provide() reject unknown tags and disallowed modes
// without importing React or the SDK's type-level-only constructs.
//
// `satisfies` links SLOT_MODES to HostSlotPropsMap at compile time: a
// tag added to the SDK map without a matching entry here is a type error.
const SLOT_MODES = {
  "toolbar.main": ["append", "prepend"],
  "toolbar.right": ["append", "prepend"],
  "content.header": ["append", "prepend"],
  "sidebar.header": ["append", "prepend"],
  "sidebar.footer": ["append", "prepend"],
  "file-row.actions": ["append", "prepend"],
  "branch-row.actions": ["append", "prepend"],
  "revision-row.actions": ["append", "prepend"],
} as const satisfies Record<keyof HostSlotPropsMap, readonly SlotMode[]>;

// Null-prototype copy: SLOT_META is indexed by a user-controlled tag.
// A normal prototype would let `provide("toString", …)` find
// `Object.prototype.toString` (truthy), bypassing the unknown-tag guard.
const SLOT_META: Record<string, readonly string[]> = Object.assign(
  Object.create(null),
  SLOT_MODES
);

// Holds a reloading bundle's provide() calls until its whole register() has
// succeeded. Validation still happens inside provide() as register() runs, so
// a bad argument is rejected and logged exactly as it is on the unstaged
// path — only the registry writes are deferred.
interface ProvideBuffer {
  add(tag: string, entry: ContributionEntry): Disposable;
  flush(): void;
  discard(): void;
}

interface StagedProvide {
  tag: string;
  entry: ContributionEntry;
  live: Disposable | null;
  dropped: boolean;
}

function createProvideBuffer(): ProvideBuffer {
  const staged: StagedProvide[] = [];

  return {
    add(tag: string, entry: ContributionEntry): Disposable {
      const item: StagedProvide = {
        tag,
        entry,
        live: null,
        dropped: false,
      };
      staged.push(item);
      // Before the commit there is nothing in the registry to remove, so a
      // plugin disposing its own contribution inside register() only has to
      // be kept out of the flush; afterwards the real Disposable owns it.
      return {
        dispose(): void {
          if (item.live) {
            item.live.dispose();
            return;
          }
          item.dropped = true;
        },
      };
    },
    flush(): void {
      for (const item of staged) {
        if (item.dropped) continue;
        item.live = contributionRegistry.provide(item.tag, item.entry);
      }
    },
    discard(): void {
      staged.length = 0;
    },
  };
}

// Builds the per-plugin registrar. log routes through the same
// PLUGIN_LOG IPC channel the renderer bridge uses, landing in
// emitPluginLog on main — identical sink and [pluginId] attribution.
//
// This path exists because renderer entries load before all plugins are
// activated, so the per-plugin bridge (which owns the IPC helper with
// fireAndForget semantics) may not exist yet. Direct IPC here ensures
// logging works during early register() calls; rejections are swallowed
// to match the fireAndForget contract and prevent unhandled rejections.
//
// A staged reload passes a buffer; every other caller writes straight into
// the registry.
function createRegistrar<C extends PluginContract>(
  pluginId: string,
  buffer?: ProvideBuffer
): RendererRegistrar<C> {
  function forward(level: LogLevel, args: unknown[]): void {
    // Fire-and-forget: register() is synchronous, so we don't await.
    // Attach a rejection handler to prevent unhandled promise rejections
    // if the main-side handler is not ready (e.g., during early boot).
    void window.electron.ipcRenderer
      .invoke(ipcEvent.PLUGIN_LOG, {
        pluginId,
        level,
        args,
      })
      .catch(() => {
        // Swallow silently — a failed log must never escalate to caller code.
        // This matches the fireAndForget semantics in the renderer bridge's
        // ipcInvokeHelper (packages/plugin-sdk/src/_internal/ipcInvokeHelper.ts).
      });
  }

  const log = {
    info: (...args: unknown[]) => forward("info", args),
    warn: (...args: unknown[]) => forward("warn", args),
    error: (...args: unknown[]) => forward("error", args),
    debug: (...args: unknown[]) => forward("debug", args),
  };

  const publish = (tag: string, entry: ContributionEntry): Disposable =>
    buffer ? buffer.add(tag, entry) : contributionRegistry.provide(tag, entry);

  return {
    log,
    // pluginId is closed over — a plugin cannot provide as another plugin.
    provide(tag: string, component: unknown, opts?: object) {
      // Page tags (`page:<id>`) carry nav metadata instead of a slot mode.
      // The tag format is `page:<pageId>` where pageId is plugin-chosen.
      if (tag.startsWith("page:")) {
        const pageId = tag.slice("page:".length);
        // .trim() so a whitespace-only id ("page:  ") is rejected too —
        // bare `!pageId` catches "" but would register a page under an
        // invisible id that no route or selector can ever name.
        if (!pageId.trim()) {
          log.warn(`provide() skipped: page tag "${tag}" has an empty page id`);
          return NOOP_DISPOSABLE;
        }

        const pageOpts = opts as
          | { nav?: Record<string, unknown>; keepAlive?: boolean }
          | undefined;
        if (!pageOpts?.nav) {
          log.warn(`provide() skipped: page tag "${tag}" requires opts.nav`);
          return NOOP_DISPOSABLE;
        }

        const nav = pageOpts.nav;
        const navScope = nav.scope as HostNavScopeName | undefined;
        if (!navScope || !VALID_NAV_SCOPES.has(navScope)) {
          const valid = [...VALID_NAV_SCOPES].join(", ");
          log.warn(
            `provide() skipped: page tag "${tag}" has invalid nav.scope "${String(navScope)}" (valid: ${valid})`
          );
          return NOOP_DISPOSABLE;
        }
        if (typeof nav.label !== "string" || !nav.label) {
          log.warn(
            `provide() skipped: page tag "${tag}" requires a non-empty nav.label`
          );
          return NOOP_DISPOSABLE;
        }
        if (typeof nav.icon !== "string" || !nav.icon) {
          log.warn(
            `provide() skipped: page tag "${tag}" requires a non-empty nav.icon`
          );
          return NOOP_DISPOSABLE;
        }
        // contributesTo is optional; validate only when present. An unknown
        // target is rejected rather than cast through, because the page would
        // otherwise register against a tab group that never renders it.
        if (
          nav.contributesTo !== undefined &&
          !VALID_CONTRIBUTES_TO.has(nav.contributesTo as string)
        ) {
          const valid = [...VALID_CONTRIBUTES_TO].join(", ");
          log.warn(
            `provide() skipped: page tag "${tag}" has invalid nav.contributesTo "${String(nav.contributesTo)}" (valid: ${valid})`
          );
          return NOOP_DISPOSABLE;
        }

        // Never typeof — memo(), forwardRef() and lazy() return objects, not
        // functions, so typeof === "function" rejects valid React components.
        // Null/undefined is the only rejection: a lazySlot() loader, a
        // defineJsComponent() factory and a plain React component are all
        // valid bodies, and the host discriminates by brand at mount time.
        if (component == null) {
          log.warn(
            `provide() skipped: body for page tag "${tag}" is null/undefined`
          );
          return NOOP_DISPOSABLE;
        }

        const validatedNav: PageNav = {
          scope: navScope,
          label: nav.label as string,
          icon: nav.icon as string,
          priority: nav.priority as number | undefined,
          contributesTo: nav.contributesTo as PageNav["contributesTo"],
          description: nav.description as string | undefined,
          defaultView: nav.defaultView as boolean | undefined,
        };
        return publish(tag, {
          pluginId,
          component,
          mode: "page",
          nav: validatedNav,
          keepAlive: pageOpts.keepAlive,
          pageId,
        });
      }

      const allowedModes = SLOT_META[tag];
      if (!allowedModes) {
        log.warn(`provide() skipped: unknown slot tag "${tag}"`);
        return NOOP_DISPOSABLE;
      }

      const slotOpts = opts as { mode?: string; order?: number } | undefined;
      const mode = slotOpts?.mode ?? "append";
      if (!allowedModes.includes(mode)) {
        log.warn(
          `provide() skipped: mode "${mode}" is not allowed for tag "${tag}" (allowed: ${allowedModes.join(", ")})`
        );
        return NOOP_DISPOSABLE;
      }

      // Same rule as page bodies above: null/undefined is the only rejection;
      // everything else reaches the host unexamined, and the per-contribution
      // error boundary contains any render failure with a more accurate
      // diagnostic than our guess would produce.
      if (component == null) {
        log.warn(
          `provide() skipped: component for tag "${tag}" is null/undefined`
        );
        return NOOP_DISPOSABLE;
      }

      return publish(tag, {
        pluginId,
        component,
        mode,
        order: slotOpts?.order,
      });
    },
  };
}

interface ImportResult {
  pluginId: string;
  mod: { default?: unknown } | null;
  durationMs: number;
  error?: unknown;
}

// Callback for replaying a pending activation that arrived before the
// entry was loaded (hydrate-before-load ordering hazard).
export type PendingActivationReplayFn = (
  pluginId: string,
  epoch: number,
  bridge: PluginBridge,
  version: string,
  source: PluginSource,
  trust: PluginTrust
) => void;

export interface LoadRendererEntriesOpts {
  pluginPathCount?: number;
  // When provided, the loader replays pending activations for entries that
  // register successfully. The runtime passes its runActivateHook method.
  onPendingActivation?: PendingActivationReplayFn;
  // Post-boot loads pass the generation from main; boot passes none.
  generation?: number;
  // Post-boot only. register() runs against a buffer, and the plugin's
  // previous contributions are replaced by the buffered ones in a single tick
  // once every fallible step has passed — so a broken rebuild leaves the UI
  // that was working mounted, and a host subscriber never sees an empty slot.
  staged?: boolean;
  // Fires when a staged registration commits. The runtime defers a reload's
  // contribution disposal until then, and the commit is what performs it.
  onCommitted?: (pluginId: string) => void;
  // Answers "is the cycle that started this staged load still the current
  // one?". False means a teardown has since superseded this rebuild, so it
  // must not mount: import() cannot be cancelled, so a bundle whose cycle is
  // gone can still arrive here long after.
  isCurrent?: () => boolean;
  // Module resolution seam. Defaults to the real timed import(); tests pass
  // a stub so they do not have to produce loadable bundles on disk. An
  // argument rather than a module-level setter so nothing shipped can be
  // repointed at runtime, and so concurrent loads cannot see each other's
  // substitution.
  importFn?: DynamicImportFn;
}

// One import result → a stored, acked entry or a reported failure. Returns
// whether the entry loaded.
function registerImportedEntry(
  result: ImportResult,
  opts?: LoadRendererEntriesOpts
): boolean {
  if (result.error) {
    reportRendererError(result.pluginId, "import", result.error);
    return false;
  }

  if (import.meta.env.DEV) {
    console.log(
      `[plugins] renderer entry loaded pluginId=${result.pluginId} ms=${result.durationMs}`
    );
  }

  const entry = result.mod?.default;
  if (!isPluginRendererEntry(entry)) {
    reportRendererError(
      result.pluginId,
      "brand-check",
      "default export failed brand check"
    );
    return false;
  }

  const buffer = opts?.staged ? createProvideBuffer() : undefined;
  try {
    entry.register(createRegistrar<never>(result.pluginId, buffer));
  } catch (err) {
    buffer?.discard();
    reportRendererError(result.pluginId, "register", err);
    // A plugin whose register() threw must NOT be stored and must
    // never be activated.
    return false;
  }

  if (buffer) {
    // Not an error — main did nothing wrong and the plugin is fine, so this
    // reports no PLUGIN_RENDERER_ERROR and does not ack: the generation main
    // is waiting on belongs to the cycle that superseded this one.
    if (opts?.isCurrent?.() === false) {
      buffer.discard();
      console.warn(
        `[plugins] renderer entry superseded pluginId=${result.pluginId} generation=${String(opts?.generation)}`
      );
      return false;
    }
    // The commit, with no await between its halves: the old contributions go
    // and the new ones land in one tick, so the registry's coalesced notify
    // reaches a subscriber once, already holding the new bundle's entries. It
    // also frees any page tag the old bundle owned before the new one claims
    // it — page tags are first-wins. A no-op when the deactivation that
    // preceded this reload already disposed them.
    contributionRegistry.disposePlugin(result.pluginId);
    buffer.flush();
    opts?.onCommitted?.(result.pluginId);
  }

  // Retain the entry so activate()/deactivate() hooks can be called
  // when the plugin's lifecycle events arrive from main.
  storeEntry(result.pluginId, entry as PluginRendererEntry<never>);

  // The ack is what re-arms rendererLive on main, which is what clears
  // "Restart to apply". It is about registration, not activation, so it
  // goes out before the pending-activation replay below. Every failure
  // path above already reported PLUGIN_RENDERER_ERROR and returned
  // without reaching here — a failed load must never ack.
  if (opts?.generation !== undefined) {
    window.electron.ipcRenderer.send(
      ipcEvent.PLUGIN_RENDERER_ENTRY_REGISTERED,
      {
        pluginId: result.pluginId,
        generation: opts.generation,
      } satisfies PluginRendererEntryRegisteredPayload
    );
  }

  // If an activation arrived before this entry loaded (the
  // hydrate-before-load ordering hazard), replay it now.
  const pending = takePendingActivation(result.pluginId);
  if (pending && opts?.onPendingActivation) {
    opts.onPendingActivation(
      result.pluginId,
      pending.epoch,
      pending.bridge,
      pending.version,
      pending.source,
      pending.trust
    );
  }

  return true;
}

export async function loadRendererEntries(
  installedPlugins: readonly InstalledPluginEntry[],
  opts?: LoadRendererEntriesOpts
): Promise<void> {
  const withRenderer = installedPlugins.filter((p) => p.renderer);
  const dynamicImport = opts?.importFn ?? timedImport;

  // Finding D: in dev, surface ordering violations early rather than
  // letting them manifest as opaque import failures. Renderer entries
  // must load after hydrateSnapshot() seeds plugin paths.
  if (import.meta.env.DEV) {
    for (const plugin of withRenderer) {
      if (!getPluginPath(plugin.pluginId)) {
        console.error(
          `[plugins] ordering violation: getPluginPath("${plugin.pluginId}") is null. ` +
            `Renderer entries must load after hydrateSnapshot() seeds plugin paths.`
        );
      }
    }
  }

  // Fire all imports concurrently (each with its own timeout) so worst
  // case is ~5 s total rather than 5 s × N serial stalls. Results are
  // processed sequentially afterward so registration order stays
  // deterministic.
  const importPromises: Promise<ImportResult>[] = withRenderer.map((plugin) => {
    const url = resolvePluginEntryUrl(
      plugin.pluginId,
      plugin.renderer!,
      opts?.generation
    );
    const start = Date.now();
    return dynamicImport(url).then(
      (mod) => ({
        pluginId: plugin.pluginId,
        mod: mod as { default?: unknown },
        durationMs: Date.now() - start,
      }),
      (error) => ({
        pluginId: plugin.pluginId,
        mod: null,
        durationMs: Date.now() - start,
        error,
      })
    );
  });

  const results = await Promise.all(importPromises);

  let loaded = 0;
  for (const result of results) {
    if (registerImportedEntry(result, opts)) loaded++;
  }

  // Finding E: summary so developers can tell at a glance whether the
  // renderer-entry system ran and how many entries loaded.
  console.log(
    `[plugins] renderer entries: loaded ${loaded} of ${withRenderer.length}`
  );

  // Keyed on installedPlugins, not on withRenderer: the skew this detects is
  // "main sent pluginPaths but no installedPlugins". A snapshot whose
  // installedPlugins is present and simply holds no plugin with a renderer
  // entry is the ordinary main-only-plugins case, and warning about it made
  // the line noise rather than a signal.
  if (installedPlugins.length === 0 && (opts?.pluginPathCount ?? 0) > 0) {
    console.warn(
      "[plugins] installedPlugins is empty, but pluginPaths is non-empty — " +
        "possible main/renderer version skew (installedPlugins missing from snapshot)"
    );
  }
}
