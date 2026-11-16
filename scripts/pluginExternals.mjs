// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Plugin-bundle externals for the host build.
//
// PLUGIN_EXTERNALS is owned by packages/plugin-sdk/src/externals.ts, which
// publishes it as `@lore-vcs/desktop-plugins-sdk/externals` for out-of-tree plugin builds.
// It is mirrored here rather than imported so this file stays readable by
// plain node with no dependency on the SDK having been built — the mirror is
// held exact by scripts/__tests__/pluginExternals.test.ts.
//
// These specifiers are marked external by the plugin builder
// (scripts/build-plugins.mjs) so each plugin doesn't ship its own copy of
// React / EDS / SDK. The renderer's import-map Vite plugin
// (scripts/vitePluginImportMap.ts) reads the same list to emit
// plugin-deps entry chunks and the production-build importmap that
// resolves the bare specifiers at runtime.
//
// `@epicgames/eds-react` is externalized so a plugin importing EDS resolves to
// the host's single instance rather than double-shipping EDS. It covers
// per-icon subpaths too — the builder rewrites them onto this barrel
// (edsIconBarrelPlugin in packages/plugin-sdk/src/cli/esbuildPlugins.ts), so no
// icon needs its own entry here or in the import map.

export const PLUGIN_EXTERNALS = Object.freeze([
  "react",
  "react/jsx-runtime",
  "react-dom",
  "react-dom/client",
  "@lore-vcs/desktop-plugins-sdk",
  "@lore-vcs/desktop-plugins-sdk/react",
  "@lore-vcs/desktop-plugins-sdk/renderer",
  "@epicgames/eds-react",
]);

// Named exports that the virtual re-export module must surface explicitly
// for each specifier. CJS packages (react, react-dom, react/jsx-runtime,
// react-dom/client)
// expose only `default` through Rollup's static analysis because the
// commonjs interop sees `module.exports = require('./cjs/...')` and can't
// discover individual bindings — `export * from "react"` ends up
// re-exporting nothing useful. The fix is to enumerate the names and emit
// `export const NAME = M.NAME;` lines from the virtual module so the
// chunk has an actual named-export surface for plugins to import.
//
// Specifiers NOT listed here use `export * from "<spec>"` (suitable for ESM/TS
// source modules — the SDK entries — where Rollup tracks names statically
// through TS source). `@epicgames/eds-react` is CJS but happens to be
// statically readable by Rollup's commonjs plugin (its package shape exposes
// individual exports rather than dynamic require), so it works via `export *`
// and doesn't need an entry here.
//
// Lists pinned to React 19.2 / react-dom 19.2 baseline. Adding a name
// from a future React version requires extending this map and rebuilding;
// a plugin author importing an unlisted name resolves to `undefined` at
// runtime. The named-list-coverage test in
// scripts/vitePluginImportMap.test.ts compares each list against the
// runtime `Object.keys(require(...))` so version drift surfaces in CI.
export const PLUGIN_EXTERNAL_NAMED_EXPORTS = Object.freeze({
  react: Object.freeze([
    "Activity",
    "Children",
    "Component",
    "Fragment",
    "Profiler",
    "PureComponent",
    "StrictMode",
    "Suspense",
    "act",
    "cache",
    "cacheSignal",
    "captureOwnerStack",
    "cloneElement",
    "createContext",
    "createElement",
    "createRef",
    "forwardRef",
    "isValidElement",
    "lazy",
    "memo",
    "startTransition",
    "unstable_useCacheRefresh",
    "use",
    "useActionState",
    "useCallback",
    "useContext",
    "useDebugValue",
    "useDeferredValue",
    "useEffect",
    "useEffectEvent",
    "useId",
    "useImperativeHandle",
    "useInsertionEffect",
    "useLayoutEffect",
    "useMemo",
    "useOptimistic",
    "useReducer",
    "useRef",
    "useState",
    "useSyncExternalStore",
    "useTransition",
    "version",
  ]),
  "react/jsx-runtime": Object.freeze(["Fragment", "jsx", "jsxs"]),
  "react-dom": Object.freeze([
    "createPortal",
    "flushSync",
    "preconnect",
    "prefetchDNS",
    "preinit",
    "preinitModule",
    "preload",
    "preloadModule",
    "requestFormReset",
    "unstable_batchedUpdates",
    "useFormState",
    "useFormStatus",
    "version",
  ]),
  "react-dom/client": Object.freeze(["createRoot", "hydrateRoot", "version"]),
});
