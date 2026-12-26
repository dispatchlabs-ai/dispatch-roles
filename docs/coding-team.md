# Coding team

Two workflows and the agents that do their steps.

**[coding](../workflows/coding.yaml)** changes an established repository.

| Step | Agent | What it does |
| --- | --- | --- |
| `level-set` | test lead | Checks that property-based tests, TLA+ and end-to-end tests prove the use cases. Deletes tests that prove nothing. Commits this separately. |
| `code` | coder | Makes the change, test first for a bug. |
| `review` | code reviewer | Reviews one exact commit without the author's conversation. Can send it back three times. |
| `pr` | PR maker | Opens an easy pull request, with an explainer video unless it is tiny. |
| `merge` | merger | Merges the reviewed commit. Sends conflicts and failing checks back to `code`. |

**[debugging](../workflows/debugging.yaml)** starts from a bug report. It builds or
starts a desktop for the codebase, reproduces the bug there, runs all of coding, then
deploys the fix. The reviewer repeats the reproduction on the desktop.

## Set it up

Workflows need a Dispatch release that supports them. Copy both files into your
application's `workflows/`. Create one folder in `agents/` for each agent they name:
`test-lead`, `coder`, `code-reviewer`, `pr-maker`, `merger`, `desktop-builder`,
`bug-reproducer` and `deployer`. Each needs an `agent.md` with a model, and an
`agent.ts`:

```ts
// agents/test-lead/agent.ts
import { defineTestLeadAgent } from "@dispatch/roles/coding-team";
export default defineTestLeadAgent({ managed: ["acme", "riley/site"] });
```

```ts
// agents/pr-maker/agent.ts
import { definePrMakerAgent } from "@dispatch/roles/coding-team";
export default definePrMakerAgent({ skills: ["company/explainer-video", "company/voice"] });
```

`defineCoderAgent`, `defineCodeReviewerAgent`, `defineDesktopBuilderAgent` and
`defineBugReproducerAgent` need no settings. Use each `agent.md` for local facts, such
as where checkouts live. Then let an agent people already talk to start the work:

```ts
export default defineAgent({ workflows: ["coding", "debugging"] });
```

To use an inference gateway, point `host.json` at it and choose a model in each
`agent.md`. Give the code reviewer a different company's model from the coder:

```json
{
  "updateDefinitions": "when-idle",
  "gateway": {
    "origin": "https://gateway.example.com",
    "credentialFile": "~/.config/dispatch/coding-team/gateway.json",
    "aliases": { "openai": "provider:openai-codex" }
  }
}
```

`managed` lists the code whose tests the test lead may change. It leaves tests
everywhere else alone.

## Decide what ships without a person

The merger and deployer have no shell. They can only use the places you list, under the
rule you give each one. A missing rule stops the host from starting.

```ts
// agents/merger/agent.ts
import { defineMergerAgent } from "@dispatch/roles/coding-team";
export default defineMergerAgent({ repositories: {
  "acme/internal-tool": "none",
  "acme/app": { from: ["slack:U0123ABCD"] },
} });
```

```ts
// agents/deployer/agent.ts
import { defineDeployerAgent } from "@dispatch/roles/coding-team";
export default defineDeployerAgent({ targets: {
  "app/production": {
    description: "The app customers use",
    run: ["./scripts/deploy", "production"],
    verify: ["./scripts/smoke", "production"],
    rollback: ["./scripts/rollback", "production"],
    approval: { from: ["slack:U0123ABCD"] },
  },
} });
```

`"none"` ships alone, but only the exact commit the `review` step passed. Each command
receives that commit as `REVIEWED_SHA`. A host runs one deploy at a time for each
target, and rolls back when `run` or `verify` fails. Separate workers do not wait for each
other, so give `run` its own lock if two could deploy at once.

## What the host needs

- Git and a signed-in GitHub CLI 2.108 or newer, which can attach videos.
- The `cua` command for desktops.
- Narration for the videos. Without it the PR maker opens the pull request and says why there is no video.

The other agents share the host's shell and GitHub sign-in. Their instructions tell
them not to merge or deploy, but the sign-in may still allow it. For a hard limit, run
them with a sign-in that cannot merge, and protect the default branch.
