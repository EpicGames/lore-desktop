// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

// Dynamic resolver: manifest-declared icon name → EDS icon component.
//
// Uses vite's `import.meta.glob` rather than a template-literal dynamic import:
// vite can't statically analyse template-literal imports against bare
// specifiers, leaving the browser with an unresolvable
// `@epicgames/eds-react/icons/<name>`. The glob expands at build time to a lazy
// chunk per file, keyed by path; we look the name up synchronously.
//
// Plugin authors write the component name (e.g. "EmojiSmileIcon"), which is
// the filename stem. The renderable set is whatever EDS ships, documented
// for plugin authors rather than kept as an allowlist here. The lookup can't
// escape the icons directory — the key space is fixed at build time.
//
// A declared name that doesn't resolve renders a question-mark glyph and, in
// dev, warns once per (pluginId, name): rendering nothing would look the same
// as declaring no icon. An undeclared icon still renders nothing.

import {
  Suspense,
  forwardRef,
  lazy,
  type ComponentType,
  type ReactNode,
} from "react";

// Glob target: EDS's own icon files (one module per icon, each exporting
// `{ <Name>, <Name> as default }`). EDS is a peer dependency, so the host's
// single installed copy is the authoritative icon source.
//
// TWO patterns are passed because vite's import-glob plugin anchors them
// differently per environment and neither form works in both:
//   - Root-absolute `/node_modules/...` expands under vitest (root = the
//     workspace) but points at a nonexistent path in the production build,
//     where electron-vite sets the renderer root to `./src/renderer`.
//   - Relative `../../../../../node_modules/...` expands in the production
//     build (anchored to this file) but globs to an empty map under vitest,
//     which won't expand a `../`-pattern escaping the project root.
// Each environment populates exactly one pattern and ignores the other (an
// unmatched pattern is a no-op), so the union is the full icon set in both.
//
// Do NOT route these through a path alias: in the production rollup build an
// alias rewrites the pattern to an absolute node_modules path and vite then
// fails to expand `*`, trying to open a literal `*.js` (ENOENT) and killing
// the build. Keep the raw relative/absolute literals below.
//
// `exhaustive: true` is REQUIRED: it forces vite's import-glob `ignore` to
// `[]`, disabling the default `**/node_modules/**` filter that would
// otherwise exclude every match.
const iconLoaders = import.meta.glob<Record<string, unknown>>(
  [
    "/node_modules/@epicgames/eds-react/dist/icons/*.js",
    "../../../../../node_modules/@epicgames/eds-react/dist/icons/*.js",
  ],
  { exhaustive: true }
);

// Vite normalises glob keys to resolved paths whose prefix differs between
// electron-vite and vitest, so index by the icon NAME (the filename stem)
// rather than reconstructing a prefix that would match only one environment.
// `EmojiSmileIcon.js` → `EmojiSmileIcon`.
const loadersByName: Record<string, () => Promise<Record<string, unknown>>> =
  Object.create(null);
for (const [key, loader] of Object.entries(iconLoaders)) {
  const stem = key.slice(key.lastIndexOf("/") + 1).replace(/\.[jt]s$/, "");
  if (stem) loadersByName[stem] = loader;
}

// Outline weight to match the built-in nav icons. Loaded through
// loadersByName so it stays out of the eager bundle.
const FALLBACK_ICON_NAME = "QuestionCircleIcon";

const nullComponent: ComponentType = () => null;

function pairKey(pluginId: string, name: string): string {
  return `${pluginId}\u0000${name}`;
}

const warnedPairs: Record<string, true> = Object.create(null);

// resolveIcon runs on every tabs render, so the warning is latched per
// (pluginId, name) rather than fired per render.
function warnUnresolvedIcon(
  pluginId: string,
  name: string,
  reason: string
): void {
  if (!import.meta.env.DEV) return;
  const key = pairKey(pluginId, name);
  if (warnedPairs[key]) return;
  warnedPairs[key] = true;
  console.warn(
    `[plugins] ${pluginId}: nav icon "${name}" ${reason}; rendering ${FALLBACK_ICON_NAME} instead`
  );
}

function pickComponent(
  mod: Record<string, unknown>,
  name: string
): ComponentType | undefined {
  // EDS ships both a named export and a default; take whichever the bundle
  // surfaces.
  const Component = mod[name] ?? mod.default;
  if (
    Component != null &&
    (typeof Component === "function" || typeof Component === "object")
  ) {
    return Component as ComponentType;
  }
  return undefined;
}

// The fallback has nothing left to degrade to, so its own failure resolves to
// a no-op component instead of recursing.
async function loadFallbackComponent(): Promise<ComponentType> {
  const loader = loadersByName[FALLBACK_ICON_NAME];
  if (!loader) return nullComponent;
  try {
    return pickComponent(await loader(), FALLBACK_ICON_NAME) ?? nullComponent;
  } catch {
    return nullComponent;
  }
}

function createIconLazy(
  name: string,
  pluginId: string,
  loader: () => Promise<Record<string, unknown>>
): ComponentType {
  return lazy(async () => {
    let reason: string;
    try {
      const Component = pickComponent(await loader(), name);
      if (Component) return { default: Component };
      reason = "resolved to no component";
    } catch {
      reason = "failed to load";
    }
    warnUnresolvedIcon(pluginId, name, reason);
    return { default: await loadFallbackComponent() };
  });
}

// EDS host components style their icon slot via
// `React.cloneElement(iconNode, { className })`, which only touches the root
// element — props handed to a Suspense boundary are dropped. A bare
// `<Suspense><LazyIcon /></Suspense>` would never receive the host's sizing
// class and stay at the default 24px.
//
// The forwardRef wrapper makes the lazy icon look like a normal component to
// cloneElement, threading any prop (className, style, ref…) through to the
// lazy icon underneath.
type IconProps = Record<string, unknown> & {
  className?: string;
  ref?: React.Ref<SVGSVGElement>;
};

function makeForwardingWrapper(
  LazyIcon: ComponentType
): ComponentType<IconProps> {
  const Wrapper = forwardRef<SVGSVGElement, IconProps>(
    function ResolvedIcon(props, ref) {
      const LazyAsAny = LazyIcon as ComponentType<IconProps>;
      return (
        <Suspense fallback={null}>
          <LazyAsAny {...props} ref={ref} />
        </Suspense>
      );
    }
  );
  return Wrapper as unknown as ComponentType<IconProps>;
}

const wrapperCache: Record<string, ComponentType<IconProps>> = Object.create(
  null
);

function cachedWrapper(
  key: string,
  createLazy: () => ComponentType
): ComponentType<IconProps> {
  const cached = wrapperCache[key];
  if (cached) return cached;
  const Wrapper = makeForwardingWrapper(createLazy());
  wrapperCache[key] = Wrapper;
  return Wrapper;
}

function fallbackIconNode(): ReactNode {
  if (!loadersByName[FALLBACK_ICON_NAME]) return null;
  const Wrapper = cachedWrapper(FALLBACK_ICON_NAME, () =>
    lazy(async () => ({ default: await loadFallbackComponent() }))
  );
  return <Wrapper />;
}

export function resolveIcon(
  name: string | undefined,
  pluginId: string
): ReactNode {
  if (!name) return undefined;
  const loader = loadersByName[name];
  if (!loader) {
    warnUnresolvedIcon(pluginId, name, "is not an EDS icon");
    return fallbackIconNode();
  }
  const Wrapper = cachedWrapper(pairKey(pluginId, name), () =>
    createIconLazy(name, pluginId, loader)
  );
  return <Wrapper />;
}
