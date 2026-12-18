# `@dispatch/roles` (`dispatchlabs-ai/dispatch-roles`)

Reusable Dispatch role packs and shared worker base image built on `@dispatch/runner` (`>=0.81.0`) and `@dispatch/mcp` (`>=0.81.1`).

## Exported Roles

- **`@dispatch/roles/neo`** — Scheduled daily security engineer covering GitHub Dependabot triage & policy-gated patch/minor auto-merge, GitHub CodeQL code-scanning alert validation & remediation PRs, and deployed-workload-only AWS Inspector v2 reviews.
- **`@dispatch/roles/wiki-editor`** — Scheduled Agent Wiki cluster curator with durable PostgreSQL pass history and read-only cloned worker boundaries.

## Shared Worker Base Image

`docker/Dockerfile.worker-base` packages Node 24 (`apt-get upgrade -y`), Python 3 + `uv`, AWS CLI v2 + SSM plugin, `gh`, `terraform`, and `tofu` in one place so OS and CLI CVE patches roll out once across all client `*-agents` repositories.

## Example (`agents/neo/agent.ts`)

```ts
import { defineNeoAgent } from "@dispatch/roles/neo";

export default defineNeoAgent({
  org: "your-org",
  orgLabel: "YourOrg",
  slackChannelId: "C0123456789",
  slackChannelName: "#security",
  schedule: { id: "daily-security-review", cron: "0 8 * * *", timezone: "America/Chicago" },
  awsInspector: { mode: "none" },
});
```
