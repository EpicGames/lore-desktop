# @lore-vcs/branch-visualizer

Visualization library for the Lore revisions graph. Ships a `<BranchVisualizer>`
React component fed by a host-supplied `IIpcProvider` adapter.

## Install

The package lives in the Lore Desktop repository under `packages/branch-visualizer` and is consumed as a workspace dependency (`"@lore-vcs/branch-visualizer": "workspace:*"`). It is not published to a public registry.

Peer dependencies:

- `react` >=18
- `react-dom` >=18
- `@epicgames/eds-react` ^3.12.0
- `@lore-vcs/sdk`, at the version in the repository's `package.json`

## Changelog

`CHANGELOG.md` ships inside the package and is the record of what each version contains. Maintain it by hand in the change that makes it.

- Every change that touches `src/`, `package.json` dependencies or peer dependencies, or the package exports adds its lines under `## [Unreleased]` at the top of the file and leaves `version` alone. The heading stays in the file, empty when nothing is pending.
- A change pushed after its change request is opened, such as a review fix or a change of scope, updates its lines in the same push, so the entry always describes what the request merges.
- A release turns `Unreleased` into `## [<version>] - <date>`, puts an empty `## [Unreleased]` back above it, and sets `version` to that version, plain `x.y.z` and not yet published. Pick the bump from the highest-impact line in the entry: major for a **Breaking** line, minor for any Added, Changed or Removed line, patch otherwise. Release when a consumer needs the build. After syncing with `main`, re-bump if another release took the number.
- Inside the entry, group lines under `### Added`, `### Changed`, `### Removed`, `### Fixed`, in that order, omitting empty groups.
- One line per user-visible change, written for the host developer and the end user. The main clause is past tense and says what changed ("Added a permanent label to the root branch", "Fixed the pill covering the zoom buttons"); a clause describing how the product behaves now may use the present tense ("a preview that opens after half a second"). No ticket keys or tracker links: the change request carries those.
- Prefix with `**Breaking:**` when the host must change its own code: a removed or renamed export, prop, action or command, or a changed callback payload or event shape. Dependency, styling and layout changes are not breaking.
- The change title's Conventional Commit type must agree with the entry: `feat` has at least one Added, Changed or Removed line, `fix` at least one Fixed line, and a change whose lines are all under one group is typed for that group. On a mismatch, fix the title or the entry; never drop or regroup a change to match the title.
- Changes limited to README, docs, tests, lint or CI config need no entry. A release with nothing user-visible, such as a toolchain change, still gets its heading with one line saying so, so every published version has an entry.

## Branch list mode

`remoteBranchesEnabled` on `<BranchVisualizer>` selects how the branch list is built. Absent or `true` requests the local and remote lists as before. `false` requests the local list only (`lore_branch_list` with `Local: true`) and, once it ends, asks `lore_branch_info` with `Remote: true` for every local branch: a remotely archived branch becomes an archive icon, a pushed one gets its remote copy, a never-pushed one stays local. Branches that are not listed (switch and focus targets, ancestors of listed branches, branches named by editor events) are resolved the same way with one default and one remote lookup. A merge parent on an unlisted branch is not drawn: one default lookup tells a personal merge bridge, whose own history is still walked so merges between listed branches keep their edges, from any other branch, which gets no lane, no icon and no walk, so a merge from a branch you do not have locally shows as a merge node without its incoming edge. The first boolean is latched for the life of the component; pass `"pending"` while the editor's setting is unknown and the overlay stays up with no list request. The library has no timer: a host that never settles the value shows the overlay forever. A local archive alone never produces an icon: a branch archived locally and still active on the remote is drawn from its remote copy when something reaches it, a leaf you archived locally is simply absent from the local list, and only a locally archived branch that was never pushed gets a LOCAL icon, when it is the ancestor of a listed branch and nothing else can place it.

## Notes

- The debug dump (`DebugDumpButton`) captures repository state, the event
  history and console logs; review it before sharing it outside your team.
- `import.meta.env` is read optionally — Redux DevTools and the debug dump only
  activate under Vite. In non-Vite (webpack/Node) consumers the library defaults
  to production behaviour with no devtools.
