# lore-desktop

Lore Desktop is a desktop client for Lore version control. It is an Electron application built with React 19, Redux Toolkit, and TypeScript.

## Code Style

### Data Structures

**Prefer POJOs over Maps/Sets** unless there's a specific need:

```typescript
// ✅ Prefer
const lookup: Record<string, Value> = {};
lookup[key] = value;

// ❌ Avoid (unless you need non-string keys, insertion order, or Map-specific API)
const lookup = new Map<string, Value>();
```

**When keys are user-controlled, use `Object.create(null)`** to avoid prototype-name collisions:

```typescript
// ✅ Prefer when keys come from file names, branch names, repo paths,
// commit messages, or any other user-supplied string. Prevents lookups
// like `lookup["toString"]` from returning `Object.prototype.toString`,
// and prevents `lookup["__proto__"] = x` from mutating the prototype.
const lookup: Record<string, Value> = Object.create(null);

// ❌ Avoid for user-keyed maps — a folder named `__proto__` or `toString`
// will corrupt lookups or crash the app.
const lookup: Record<string, Value> = {};
```

Same applies to `useRef<Record<string, …>>(Object.create(null))` for refs
that index by user-controlled strings.

### Boolean Comparisons

**Avoid explicit `=== true` or `=== false` checks** unless distinguishing from other falsy/truthy values:

```typescript
// ✅ Prefer
if (node.status?.flagConflict) {
}
if (!isEnabled) {
}
const disabled = hasConflict && !isResolved;

// ❌ Avoid
if (node.status?.flagConflict === true) {
}
if (isEnabled === false) {
}
const disabled = hasConflict === true && isResolved === false;
```

### Comments

Applies to all `.ts`/`.tsx`/`.js`/`.mjs`/`.cjs` files. Write only comments that carry information the code cannot:

- **Why, not what**: a non-obvious rationale, constraint, gotcha, ordering/security/performance note, or invariant.
- **Workarounds**: what is being worked around, why the simpler approach fails, and why this one is safe.
- **TODOs**: with a reference to the issue that tracks the work.

If a comment only restates the code, delete it and fix the names instead. Keep comments short and use `//` only: no JSDoc or block comments in TS/JS. Prefer moving non-obvious logic into a named utility over explaining it in place. Never remove an SPDX copyright or license header.

### Copyright Headers

**Every new source file must start with the SPDX copyright and license header.** Applies
to `.ts`, `.tsx`, `.js`, `.mjs`, `.cjs`, `.css`, `.scss`, and `.html` files (JSON
and other comment-less formats are exempt). The header is the first two lines (after a
shebang/doctype if present), followed by a blank line:

```typescript
// SPDX-FileCopyrightText: 2026 Epic Games, Inc.
// SPDX-License-Identifier: MIT

import { ... } from "...";
```

```css
/* SPDX-FileCopyrightText: 2026 Epic Games, Inc. */
/* SPDX-License-Identifier: MIT */
```

Run `pnpm run copyright:generate` to add missing headers (idempotent), or
`pnpm run copyright:check` to verify — `pnpm lint` runs the check and fails if any
in-scope file is missing it.

### Communication

**When in doubt, ask before implementing.** Present options when multiple valid solutions exist rather than assuming an approach.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Electron Application                      │
├─────────────────────────────────────────────────────────────┤
│  Main Process (src/main/)                                   │
│  ├── database/  - SQLite persistence (Redux state, settings)│
│  ├── lore/      - Lore SDK integration via IPC               │
│  ├── fs/        - File system operations & watching         │
│  └── utils/     - Shared utilities for main process         │
├─────────────────────────────────────────────────────────────┤
│  Preload (src/preload/)                                     │
│  └── IPC bridge between main and renderer                   │
├─────────────────────────────────────────────────────────────┤
│  Renderer Process (src/renderer/)                           │
│  ├── state/      - Redux slices, actions, middlewares       │
│  ├── components/ - React UI components (Redux-connected)    │
│  ├── pages/      - Route-level page components              │
│  └── utils/      - Utilities including syntax highlighting  │
├─────────────────────────────────────────────────────────────┤
│  Shared (src/shared/)                                       │
│  └── Types & IPC event definitions                          │
└─────────────────────────────────────────────────────────────┘
```

## Directory Structure

```
src/
├── main/           # Electron main process
│   ├── database/   # SQLite persistence (better-sqlite3)
│   ├── fs/         # File operations, watching, downloads
│   ├── lore/       # Lore SDK wrapper (@lore-vcs/sdk)
│   └── utils/      # Main process utilities
├── preload/        # Electron preload scripts
├── renderer/       # React frontend
│   └── src/
│       ├── components/  # UI components
│       ├── pages/       # Route pages
│       ├── state/       # Redux slices, middlewares, selectors
│       └── utils/       # Utilities & highlighting
└── shared/         # Cross-process types & IPC events
```

## State Structure

| Location                              | Purpose                                       |
| ------------------------------------- | --------------------------------------------- |
| `src/renderer/src/state/slices/`      | Redux slices                                  |
| `src/renderer/src/state/actions/`     | Async thunks (`lore[Entity][Action]` pattern) |
| `src/renderer/src/state/selectors/`   | Memoized selectors                            |
| `src/renderer/src/state/middlewares/` | Redux middlewares                             |

## Main Process Modules

### Database (`src/main/database/`)

SQLite persistence using `better-sqlite3`. Tables with JSON validation:

- `redux_state_slices` - Application state, one row per persisted slice; main accepts only the keys in `src/shared/reduxStateSlices.ts`, and the renderer sends only changed slices (synchronously on `beforeunload`)
- `redux_state` - Pre-split single row, kept frozen for a downgraded build; read only when there are no slice rows
- `app_settings` - Window dimensions, UI preferences

### Lore SDK (`src/main/lore/`)

Wrapper around `@lore-vcs/sdk/experimental` for Electron IPC:

- Streaming event pattern via `asyncIter()`
- Security: only commands in `src/main/lore-allowlist.ts` run; main confines repository and path arguments

### File System (`src/main/fs/`)

Secure file operations with path traversal protection:

- `fs.ts` - IPC orchestrator
- `readDirTree.ts` - Recursive directory traversal
- `downloadAsset.ts` - File/folder export with zip
- `watchRepo.ts` - Debounced change detection (1500ms)

## IPC Events

Event namespaces in `src/shared/ipcEvents.ts`:

| Namespace      | Purpose                                     |
| -------------- | ------------------------------------------- |
| `repository:*` | File system operations                      |
| `lore:*`       | Version control (invoke, event, invoke:end) |
| `redux:*`      | State persistence                           |
| `app:*`        | Application settings                        |
| `console:*`    | Console panel state                         |
| `dialog:*`     | Native dialogs (open directory)             |

## Development

```bash
pnpm install                      # Install dependencies
pnpm dev -- /path/to/repository   # Development (repo path required)
pnpm test                         # Tests
pnpm typecheck                    # Type check
pnpm lint                         # ESLint, then the copyright header check (what CI runs)
pnpm lint:fix                     # Same checks with ESLint --fix
pnpm knip                         # Dead-code lint (unused files/exports/deps)
pnpm knip:fix                     # Auto-remove dead exports & unused deps
pnpm build:mac                    # Build macOS
```

Run `pnpm lint:fix` before every commit and commit the files it changes. CI
runs `pnpm lint`, which changes no file and fails on any error.

`pnpm knip` is report-only; `pnpm knip:fix` modifies files. Config in `knip.ts`.

```bash
LORE_PLUGIN_DEV_ROOTS=/path/to/my-plugins:/other/root pnpm dev -- /path/to/repository
```

Linked plugin folders (Plugins → Link a plugin folder) are served by the dev
server only from these roots (`path.delimiter`-separated); packaged builds are
unaffected.

```bash
LORE_DESKTOP_TOKEN=<api-key> pnpm dev -- /path/to/repository
```

Logs in with a Lore API key without the browser. `--token`/`-t` is ignored,
because arguments are visible to other processes. Under `pnpm dev`, the key
stays in the environment of:

- `pnpm` and `scripts/dev.mjs`, which start with it. The launcher removes it
  from its own `process.env`, so its plugin build (`build-plugins.mjs`) does not
  get it. Neither process can clear the startup environment that the OS shows
  to the same user (`ps eww`, `/proc/<pid>/environ`).
- `electron-vite`, for the whole session, and the processes it spawns that
  inherit its environment: Electron, and Vite's `esbuild` service. The
  launcher passes the key only to `electron-vite`, because it starts Electron
  again after every main rebuild and the environment is the only channel it
  passes on.

Electron main removes the key from its environment when it starts, so the
lore workers and other processes main spawns do not get it.

## Common Patterns

### IPC Handler Pattern

```typescript
export function initModuleIPC(ipcMain: Electron.IpcMain) {
  ipcMain.handle(ipcEvent.EVENT_NAME, async (_event, args) => {
    return result;
  });
}

export function shutdownModuleIPC() {
  // Cleanup resources
}
```

### Redux Slice Testing

```typescript
import { sliceTester, Tester } from "../../utils/sliceTester";

let tester: Tester<IStateType>;
beforeEach(() => {
  tester = sliceTester(reducer);
});

it("updates state", () => {
  tester(initialState, action(payload), expectedState);
});
```

### Connected Component Pattern

```
ComponentConnected.tsx  - Redux bindings
Component.tsx           - Pure presentation (optional)
index.ts                - Re-exports
```

## Troubleshooting

**Error**: `No repository path provided`
**Fix**: `pnpm dev -- /path/to/repository`

**Error**: `An entry point is required in the electron vite main config`
**Fix**: Insert `--` before path: `pnpm dev -- /path`

## Plugin Documentation

The plugin authoring guide is in [`docs/plugins/`](docs/plugins/README.md): SDK surface, manifest, access grants, lifecycle, build and packaging. Keep it in step with the SDK in `packages/plugin-sdk`.

## Design Proposals

- **PRDs**: what users need and why, not how. They inform LEPs and live in `docs/requirements/<project>-prd.md`.
- **LEPs**: designs needing agreement before implementation, in `docs/proposals/`. Follow the [LEP guidance](docs/proposals/README.md).
- **ADRs**: narrow architecture decisions made during or after implementation, in `docs/decisions/`, linking to a parent LEP when relevant.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow, commit and change request conventions, and the header policy.
