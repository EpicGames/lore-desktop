# @lore-vcs/branch-visualizer

Visualization library for the Lore revisions graph. Ships a `<BranchVisualizer>`
React component fed by a host-supplied `IIpcProvider` adapter.

## Install

The package lives in the Lore Desktop repository under `packages/branch-visualizer` and is consumed as a workspace dependency (`"@lore-vcs/branch-visualizer": "workspace:*"`). It is not published to npm yet.

Peer dependencies:

- `react` >=18
- `react-dom` >=18
- `@epicgames/eds-react` ^3.12.0
- `@lore-vcs/sdk`, at the version in the repository's `package.json`

## Changelog

`CHANGELOG.md` ships inside the package and is the record of what each version contains. Maintain it by hand in the change that makes it.

- Every change that touches `src/`, `package.json` dependencies or peer dependencies, or the package exports adds its lines under `## [Unreleased]` at the top of the file and leaves `version` alone. The heading stays in the file, empty when nothing is pending.
- A release turns `Unreleased` into `## [<version>] - <date>`, puts an empty `## [Unreleased]` back above it, and sets `version` to that version, plain `x.y.z` and not yet published. Pick the bump from the highest-impact line in the entry: major for a **Breaking** line, minor for any Added, Changed or Removed line, patch otherwise. Release when a consumer needs the build. After syncing with `main`, re-bump if another release took the number.
- Inside the entry, group lines under `### Added`, `### Changed`, `### Removed`, `### Fixed`, in that order, omitting empty groups.
- One line per user-visible change, written for the host developer and the end user. The main clause is past tense and says what changed ("Added a permanent label to the root branch", "Fixed the pill covering the zoom buttons"); a clause describing how the product behaves now may use the present tense ("a preview that opens after half a second"). No ticket keys or tracker links: the change request carries those.
- Prefix with `**Breaking:**` when the host must change its own code: a removed or renamed export, prop, action or command, or a changed callback payload or event shape. Dependency, styling and layout changes are not breaking.
- The change title's Conventional Commit type must agree with the entry: `feat` has at least one Added, Changed or Removed line, `fix` at least one Fixed line, and a change whose lines are all under one group is typed for that group. On a mismatch, fix the title or the entry; never drop or regroup a change to match the title.
- Changes limited to README, docs, tests, lint or CI config need no entry. A release with nothing user-visible, such as a toolchain change, still gets its heading with one line saying so, so every published version has an entry.

## Notes

- The debug dump (`DebugDumpButton`) captures repository state, the event
  history and console logs; review it before sharing it outside your team.
- `import.meta.env` is read optionally — Redux DevTools and the debug dump only
  activate under Vite. In non-Vite (webpack/Node) consumers the library defaults
  to production behaviour with no devtools.
