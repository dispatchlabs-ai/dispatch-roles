# Changelog

## [Unreleased]

## [0.3.0] - 2026-12-26

- Add `@dispatch/roles/coding-team` and the [coding and debugging workflows](docs/coding-team.md). Requires Dispatch 0.85.0 or newer. Requirements for the other roles are unchanged.
- Build and test against Dispatch 0.85.0 and Pi Durable 1.11.0.

## [0.2.1] - 2026-12-19

- Tighten Neo's prompt in `@dispatch/roles/neo`:
  - Require pre-push CI parity checks (formatter, linter, typecheck, build, and tests) before opening remediation PRs.
  - Enforce the per-run remediation PR cap before cloning/editing so Neo does not leave unsubmitted local patches ("patch prepared, no PR").
  - Require backticks around Go module paths, filenames, and domain-like names so Slack never auto-linkifies tokens like `golang.org/x/net`, and keep punctuation outside `<url|label>` links.

## [0.2.0] - 2026-12-18

- Add `@dispatch/roles/video-creator` (`defineVideoCreatorAgent`, `defineVideoReviewerAgent`, `buildVideoCreatorInstructions`, `buildVideoReviewerInstructions`) for reusable narrated walkthrough and explainer video pipelines with independent review handoffs.
- Bundle reusable role skills (`skills/edit-wiki/SKILL.md`, `skills/narrated-demo/SKILL.md`, `skills/aws-architecture-diagram/SKILL.md`) and export `@dispatch/roles/skills` (`roleSkillsDir`, `getRoleSkillPath`, `readRoleSkill`, `BUNDLED_ROLE_SKILLS`).
- Add `docker/Dockerfile.coordinator-base` (Debian Node 24 + security upgrades + AWS RDS CA bundle) alongside `docker/Dockerfile.worker-base`.

## [0.1.0] - 2026-12-18

- Initial release of `@dispatch/roles` with reusable `defineNeoAgent` (Dependabot + CodeQL + AWS Inspector + Slack digest), `neoSlackManifest`, `defineWikiEditorAgent`, and shared `docker/Dockerfile.worker-base`.
