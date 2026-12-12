<!-- Mirrors Lore CONTRIBUTING.md as of 2026-11 -->
# Contributing

Lore Desktop follows the Lore project contribution process. Issues
and pull requests are welcome in this repository.

## Build and test

Prerequisites, installing dependencies, running the app, and building
installers are covered in
[Build and run the app from source](docs/developing/build-and-run-from-source.md).

## Checks

Tests, linting, and type checks must pass before any PR is merged:

```sh
pnpm test
pnpm lint
pnpm typecheck
```

`pnpm lint` runs ESLint without changing any file. If ESLint passes, it then
checks that every TypeScript, JavaScript, CSS, and HTML source file starts
with a copyright line and the MIT SPDX identifier, as described in
[Copyright headers](#copyright-headers). `pnpm lint:fix` runs the same checks
with `--fix`. Run `pnpm format` to apply the project's Prettier formatting.

## Before you code

For anything beyond a trivial fix, open a GitHub Issue and wait for a
maintainer to weigh in before investing significant effort. Changes to Lore
itself — the CLI, the server, or the SDK the app is built on — belong in the
[Lore repository](https://github.com/EpicGames/lore), not here.

Lore Desktop uses Lore's
[LEP process](https://github.com/EpicGames/lore/blob/main/CONTRIBUTING.md#lore-enhancement-proposals)
for large or cross-cutting changes. Proposals for this app live in
[`docs/proposals/`](docs/proposals/README.md) in this repository.

## Commit sign-off

Every commit must include a `Signed-off-by:` line. Add it with
`git commit -s`. The [DCO](DCO), patent affirmation, and license
compatibility policy are defined in the canonical contributing doc.

## Commit messages and change descriptions

Commit messages and change descriptions are public once they reach GitHub. Write them so they make sense to someone outside Epic:

- Title: `type(scope): lowercase summary`, for example `fix(files-tree): hide the repository's own metadata folder`.
- Body: a `## Summary` that says why the change is needed and why this approach, and a `## Test Plan` that lists what you did to verify it beyond what CI covers.
- Refer to public issues and pull requests (`#123`, or a `github.com` link) and to files, functions and tests in this repository.
- Leave out internal issue tracker keys and links, internal review links, internal hostnames and the names of internal tools. If a tracker needs the link, attach it to the change request as a link instead of writing it in the description.

## Copyright headers

Preserve your own copyright on the code you contribute. For new files, add a
copyright line and an SPDX identifier at the top:

```text
// SPDX-FileCopyrightText: 2026 Jane Smith
// SPDX-License-Identifier: MIT
```

When modifying existing files, leave Epic's copyright line in place and add
your own below it. `pnpm copyright:generate` adds Epic's header to any source
file that has none.

## Full contribution policy

The full PR process, review process, AI assistance policy, legal terms, and
community channels are published in the Lore repository:

→ [Lore CONTRIBUTING.md](https://github.com/EpicGames/lore/blob/main/CONTRIBUTING.md)
