---
lep: 2026-09-23-adopt-lore-enhancement-proposals
title: Adopt Lore Enhancement Proposals for Lore Desktop
authors:
  - Kris Bulman
status: Accepted
created: 2026-09-23
updated: 2026-11-09
discussion: Reviewed before the open source release, no public pull request exists
---

# Adopt Lore Enhancement Proposals for Lore Desktop

## Summary

We propose adopting Lore Enhancement Proposals (LEPs) for design review before implementation in Lore Desktop. LEPs replace human-readable technical design proposals and the RFC workflow; RFCs are retired as a separate proposal type. We will use Lore's proposal format and Draft, Accepted and Rejected states, with checklists adapted for this repo. LEPs will define the agreed design; PRDs supply product requirements, ADRs record narrow architecture decisions made during or after implementation, and specs and plans describe implementation.

## Motivation

Our plugin PRD, RFC and research in `context/refs/` have no shared proposal lifecycle or compatibility checklist. Reviewers need a consistent place to discuss a design, its alternatives and its effect on users before implementation begins.

Contributors should be able to understand decisions without Epic access. Lore already has a [proposal process](https://github.com/EpicGames/lore/blob/main/docs/proposals/README.md) we can use, with public citations and explicit compatibility, migration, security and privacy sections.

## Goals / Non-Goals

### Goals

- Review changes that meet the LEP bar before implementation, with a recorded acceptance or rejection.
- Give authors and reviewers the same format and vocabulary as Lore, adapted for our desktop application and plugins.
- Keep proposals and their reasoning readable by future external contributors.
- Give each document type a defined home in the repo.

### Non-Goals

- Replace PRDs, ADRs or AI-generated implementation specs and plans with LEPs.
- Add authoring skills, automated structure checks or extra lifecycle states.
- Migrate existing documents or change authoring tools in this proposal.

## Proposed Design

We will add a README and template under `docs/proposals/`, adapting Lore's compatibility and non-functional checklists for our desktop application and plugins. Authors copy the template to `YYYY-MM-DD-<slug>.md` and open a pull request. An LEP starts as Draft; on merge it records Accepted or Rejected. Acceptance is binding and required before implementation. Both outcomes remain in the repo. Authors can withdraw drafts by closing their pull requests; replacement proposals use `replaces` and `superseded-by`. People and agents follow the README; we add no skill.

An LEP is required for designs needing agreement from affected teams or owners, such as contested approaches or shared contract changes. Without a need for separate design approval, specs and plans are enough, regardless of size. Work within an accepted LEP needs no new proposal unless the design changes. Proposals support factual claims with public sources or enough detail in the body to assess them; `discussion` links the pull request where the LEP is reviewed. The document layout is below. `docs/requirements/` is created with its first document.

- **PRD**: what users need and why, not how
  - Repo: `docs/requirements/<project>-prd.md`
  - When a proposed change meets the LEP bar, its PRD informs an LEP that must be accepted before implementation
- **LEP**: the design proposal for changes that meet the LEP bar
  - Repo: `docs/proposals/YYYY-MM-DD-<slug>.md`
  - Describes compatibility, rollout and alternatives considered
- **ADR**: records a narrow ruling made during or after implementation, often under an LEP. ADRs continue.
  - Repo: `docs/decisions/<NNNNN>-<slug>.md`
- **Spec and plan**: AI feature design and execution below the LEP bar
  - Repo: not committed; agents may use local working copies

## Compatibility

- **Plugin SDK and published packages:** N/A - no plugin or package interfaces change.
- **IPC contracts:** N/A - no process or plugin messages change.
- **Local repositories and settings:** N/A - no repository, database or settings formats change.
- **Native Lore binding:** N/A - no native SDK or server compatibility changes.
- **Desktop platforms and installed versions:** N/A - no platform, installer or update behaviour changes.

## Non-Functional Considerations

- **UI responsiveness and large repositories:** Unchanged; no runtime code changes.
- **Memory and background work:** Unchanged; no new allocations, watchers or background tasks.
- **Concurrent operations:** Unchanged; no command or event handling changes.
- **Failure recovery and offline behaviour:** Unchanged; no recovery, connection or update handling changes.
- **Accessibility:** Unchanged in the application. Proposals use headings, lists and descriptive links.

## Migration Plan

After acceptance, technical proposals that meet the approval bar will use LEPs. A separate follow-up will move PRDs to `docs/requirements/` and take old RFCs and AI working artifacts out of the repository. It will update repo instructions and pull request guidance to guide LEP use and suggest ADRs for narrow architecture decisions, linking a parent LEP when relevant. It will also update references and ignore rules. Existing ADRs remain ADRs; an old RFC does not become an accepted LEP. Fix or revert any migration that leaves documents undiscoverable.

## Security Considerations

This proposal changes no runtime trust boundary or authentication path. Proposal authors must keep credentials and confidential material out of documents intended for public release. A public citation rule does not authorize publishing private source material.

## Privacy Considerations

LEPs include author identifiers and review references in frontmatter. Authors should use an identifier suitable for publication and avoid including personal data from internal discussions. This process adds no collection of application user data.

## Risks and Assumptions

**Assumptions**

- **Assumption:** Reviewers apply the LEP bar before implementation. _invalidated if:_ changes meeting it routinely land without an accepted proposal.

**Risks**

- **Risk:** Authors write an LEP for every small change. _mitigation:_ apply the stated LEP bar and keep narrower decisions on the ADR or spec path.

## Drawbacks

- Authors and reviewers must prepare and resolve a proposal before implementing changes that meet the LEP bar.
- We must maintain our README and template as Lore's guidance evolves.
- Moving documents requires changes to tooling and existing references.

## Alternatives Considered

### Keep the artifacts we produce in context/refs as the proposal process

_Rejected because:_ our current formats lack the shared lifecycle and required compatibility, migration, security and privacy analysis. Extending them would create a separate process to maintain alongside Lore's.

### Adopt LEPs with authoring and review skills

_Rejected because:_ the README already provides the authoring rules, and reviewers can check the format directly. We do not need additional skills to introduce the process.

### Add more lifecycle states and automated gates

_Rejected because:_ Draft, Accepted and Rejected describe the review outcomes we need. Additional states and gates would add maintenance without resolving a current requirement.

## Prior Art

Lore introduced its process through a [founding LEP](https://github.com/EpicGames/lore/blob/main/docs/proposals/2026-04-27-lore-enhancement-proposals.md), README and template. This proposal follows that structure, adapts the checklists for Lore Desktop, and omits the authoring and review skills. The [Lore README](https://github.com/EpicGames/lore/blob/main/docs/proposals/README.md) defines the section guidance and public citation rules we adopt. Retiring our RFC workflow and keeping AI specs and plans out of the repository are our adaptations.

## Unresolved Questions

None currently recorded.
