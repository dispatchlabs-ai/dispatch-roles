# Changelog

## [0.2.0] - 2026-12-18

- Add `@dispatch/roles/video-creator` (`defineVideoCreatorAgent`, `defineVideoReviewerAgent`, `buildVideoCreatorInstructions`, `buildVideoReviewerInstructions`) for reusable narrated walkthrough and explainer video pipelines with independent review handoffs.
- Bundle reusable role skills (`skills/edit-wiki/SKILL.md`, `skills/narrated-demo/SKILL.md`, `skills/aws-architecture-diagram/SKILL.md`) and export `@dispatch/roles/skills` (`roleSkillsDir`, `getRoleSkillPath`, `readRoleSkill`, `BUNDLED_ROLE_SKILLS`).
- Add `docker/Dockerfile.coordinator-base` (Debian Node 24 + security upgrades + AWS RDS CA bundle) alongside `docker/Dockerfile.worker-base`.

## [0.1.0] - 2026-12-18

- Initial release of `@dispatch/roles` with reusable `defineNeoAgent` (Dependabot + CodeQL + AWS Inspector + Slack digest), `neoSlackManifest`, `defineWikiEditorAgent`, and shared `docker/Dockerfile.worker-base`.
