# `@dispatch/roles`

Reusable Dispatch agent roles, bundled role skills, and shared ARM64 coordinator/worker base Dockerfiles.

## Included Roles

- **`@dispatch/roles/neo`** — Security engineer (`defineNeoAgent`, `buildNeoInstructions`, `neoSlackManifest`) covering daily GitHub Dependabot PR validation & policy-gated auto-merge, open vulnerability alerts, CodeQL / Code Scanning alert validation & human-reviewed fix PRs, deployed-only AWS Inspector v2 reviews, and concise Slack digests (with automatic interactive thread dedup).
- **`@dispatch/roles/wiki-editor`** — Scheduled wiki curator (`defineWikiEditorAgent`, `createWikiEditorExtension`, `buildWikiEditorInstructions`) enforcing read-only cloned worker analysis, atomic coordinator writes, and durable PostgreSQL cooldown state (`stateKind`).
- **`@dispatch/roles/video-creator`** — Narrated walkthrough and explainer video pipeline (`defineVideoCreatorAgent`, `defineVideoReviewerAgent`, `buildVideoCreatorInstructions`, `buildVideoReviewerInstructions`) enforcing narration-first timing, provenance metadata, SHA-256 receipts, and independent reviewer separation.
- **`@dispatch/roles/coding-team`** — Test lead, coder, code reviewer, PR maker, merger, desktop builder, bug reproducer and deployer, for the [coding and debugging workflows](docs/coding-team.md).

## Bundled Skills (`@dispatch/roles/skills`)

- `skills/edit-wiki/SKILL.md` — Bounded cluster wiki curation procedure.
- `skills/narrated-demo/SKILL.md` — Narrated product walkthrough workflow.
- `skills/aws-architecture-diagram/SKILL.md` — Zoomable SVG + 2× PNG AWS architecture diagramming workflow.

## Shared Base Dockerfiles (`docker/`)

- `docker/Dockerfile.coordinator-base` — Node 24 slim + Debian security upgrades + AWS RDS CA bundle (`/etc/ssl/certs/aws-rds-global-bundle.pem`).
- `docker/Dockerfile.worker-base` — Node 24 slim + Python 3 / `uv` + AWS CLI v2 + SSM + `gh` + `terraform` + `tofu`.
