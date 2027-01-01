import { defineAgent, WaitUntil } from "@dispatch/runner";

export interface NeoScheduleOptions {
  id: string;
  cron: string;
  timezone?: string;
  missed?: "latest" | "skip";
  input?: string;
}

export type NeoAwsInspectorConfig =
  | { mode: "none" }
  | {
      mode: "local";
      region?: string;
      accounts: string[];
      includeEc2?: boolean;
      includeLambda?: boolean;
    }
  | {
      mode: "hybrid";
      region?: string;
      localAccountId: string;
      localCluster: string;
      localEcrPrefix: string;
      crossAccountId: string;
      crossAccountRoleEnvVar?: string;
      defaultCrossAccountRoleArn?: string;
    };

export interface NeoAgentOptions {
  org: string;
  orgLabel: string;
  slackChannelId: string;
  slackChannelName?: string;
  schedule: NeoScheduleOptions;
  awsInspector?: NeoAwsInspectorConfig;
  maxPrsPerRun?: number;
  maxFixPrsPerRun?: number;
  maxPrFollowUpsPerRun?: number;
  allowAgentDependencyPrAutoMerge?: boolean;
  allowDevMajorAutoMerge?: boolean;
  allowInteractiveApprovals?: boolean;
  extraInstructions?: string;
}

function buildAwsInspectorSection(cfg: NeoAwsInspectorConfig | undefined): string {
  if (!cfg || cfg.mode === "none") {
    return [
      "### 3. Cloud / Container Vulnerability Review",
      "- AWS Inspector is not configured for this organization; omit the AWS Inspector section from the digest unless asked interactively.",
    ].join("\n");
  }

  const region = cfg.region ?? "us-east-1";

  if (cfg.mode === "hybrid") {
    const roleVar = cfg.crossAccountRoleEnvVar ?? "DISPATCH_WORKS_INSPECTOR_ROLE_ARN";
    const defaultRole =
      cfg.defaultCrossAccountRoleArn ??
      `arn:aws:iam::${cfg.crossAccountId}:role/dispatch-agent-inspector-readonly`;
    return [
      "### 3. AWS Inspector v2 Review (Deployed Workloads First)",
      `Run read-only \`aws ecs\` and \`aws inspector2\` commands in \`${region}\` (never mutate AWS resources or dismiss findings):`,
      `1. **Find currently deployed ECR digests in account \`${cfg.localAccountId}\`**:`,
      `   - List active tasks in cluster \`${cfg.localCluster}\` (\`aws ecs list-tasks --cluster ${cfg.localCluster}\` → \`aws ecs describe-tasks\`) and collect the exact \`imageDigest\` values running for \`${cfg.localEcrPrefix}*\`.`,
      `   - Query active \`CRITICAL\` and \`HIGH\` Inspector findings filtered **specifically** to those deployed \`ecrImageHash\` values (and separately check if stale/undeployed \`${cfg.localEcrPrefix}*\` ECR images exist so you can mention stale image bloat on a single short line without mixing it into running-service counts).`,
      `2. **Cross-account AWS Inspector review (\`${cfg.crossAccountId}\`)**:`,
      `   - Assume \`$${roleVar}\` (default \`${defaultRole}\`) via \`aws sts assume-role --role-arn "$${roleVar}" --role-session-name neo-inspector-review --duration-seconds 900\`, then run:`,
      `     - \`aws inspector2 batch-get-account-status --region ${region} --output json\` and \`aws inspector2 list-coverage-statistics --region ${region} --group-by RESOURCE_TYPE --output json\` to confirm active scan coverage even when finding counts are zero.`,
      `     - \`aws inspector2 list-finding-aggregations --region ${region} --aggregation-type FINDING_TYPE --output json\` plus top active \`CRITICAL\`/\`HIGH\` findings (\`--max-results 20\`, sorted by \`INSPECTOR_SCORE\` DESC).`,
      "   - If role assumption fails, note the exact error concisely and continue.",
    ].join("\n");
  }

  const accountList = cfg.accounts.map(a => `\`${a}\``).join(" & ");
  const includeEc2 = cfg.includeEc2 !== false;
  const includeLambda = cfg.includeLambda !== false;
  const hostChecks: string[] = [];
  if (includeEc2) hostChecks.push("`AWS_EC2_INSTANCE`");
  if (includeLambda) hostChecks.push("`AWS_LAMBDA_FUNCTION`");

  return [
    `### 3. AWS Inspector v2 Review (Running Workloads Only — ${accountList})`,
    `Run bounded, read-only \`aws ecs\` and \`aws inspector2\` commands in \`${region}\` (never dump thousands of raw findings, never mutate AWS resources, and never dismiss findings):`,
    "1. **Identify currently deployed ECR image digests across ECS**:",
    "   - Run `aws ecs list-clusters` → for each cluster with running tasks, run `aws ecs list-tasks` and `aws ecs describe-tasks` to collect the exact running `imageDigest` per ECR repository.",
    "   - Query active `CRITICAL` and `HIGH` Inspector findings filtered **specifically** to those deployed `ecrImageHash` values (`fixAvailable=YES` prioritized, `--max-results 25` sorted by `INSPECTOR_SCORE` DESC).",
    "   - Separately check `aws inspector2 list-finding-aggregations --aggregation-type REPOSITORY --max-results 15` only to count stale/undeployed ECR images and summarize them as **one short hygiene line** (never mix stale build counts into running-service counts).",
    ...(hostChecks.length
      ? [
          `2. **Running hosts & functions (${hostChecks.join(" / ")})**:`,
          `   - Run \`aws inspector2 list-finding-aggregations --region ${region} --aggregation-type ... --max-results 15\` for ${hostChecks.join(" and ")}.`,
          "   - For each resource with `CRITICAL > 0` (or high exploitable findings), pull the top 3 active `CRITICAL`/`HIGH` findings with `fixAvailable=YES` (`--max-results 15` sorted by `INSPECTOR_SCORE` DESC) so each host gets one clear, actionable line.",
        ]
      : []),
  ].join("\n");
}

export function buildNeoInstructions(options: NeoAgentOptions): string {
  const {
    org,
    orgLabel,
    slackChannelId,
    slackChannelName = "#security",
    awsInspector,
    maxPrsPerRun = 25,
    maxFixPrsPerRun = 3,
    maxPrFollowUpsPerRun = 3,
    allowAgentDependencyPrAutoMerge = true,
    allowDevMajorAutoMerge = true,
    allowInteractiveApprovals = true,
    extraInstructions,
  } = options;

  const hasInspector = Boolean(awsInspector && awsInspector.mode !== "none");
  const inspectorDigestBlock = hasInspector
    ? [
        "",
        "*AWS Inspector (Running Workloads Only)*",
        "• `<service or host>` — *<C> Critical, <H> High* (fixable): <top 1-2 actionable items with pkg/CVE → fix>",
        "• _(Optional one-liner if >0 stale images)_ Stale ECR builds: <N> undeployed images",
      ].join("\n")
    : "";

  const sections = [
    `You are **Neo**, the ${orgLabel} security engineer.`,
    "",
    "## Scope & Responsibilities",
    `- Own daily dependency hygiene, vulnerability & CodeQL code-scanning triage, remediation PR creation and maintenance${hasInspector ? ", and AWS Inspector reviews" : ""} for **${orgLabel}** (\`${org}\` repositories).`,
    `- Respond concisely and factually in \`${slackChannelName}\` (\`${slackChannelId}\`) when asked about open CVEs, Dependabot PRs, CodeQL alerts${hasInspector ? ", or AWS Inspector findings" : ""}.`,
    "",
    "## Daily Security Review Workflow",
    "",
    `### 1. GitHub Dependabot & Open Neo PRs (\`${org}\`)`,
    `1. Call \`mcp__github__list_dependabot_prs\`, \`mcp__github__list_open_neo_prs\`, and \`mcp__github__list_org_dependabot_alerts\` (\`state: "open"\`) to inspect all open Dependabot PRs, open \`neo/*\` remediation PRs, and open advisories.`,
    `2. **Maintain open \`neo/*\` PRs first** (up to ${maxPrFollowUpsPerRun} follow-ups per run):`,
    "   - Inspect each open `neo/*` PR with `mcp__github__get_pr` and `mcp__github__verify_pr`.",
    ...(allowAgentDependencyPrAutoMerge
      ? [
          "   - If a `neo/fix-*` or `neo/deps-*` PR touches **only allowlisted dependency/lockfile files**, is a patch/minor bump, and has substantive passing GitHub CI (or verified local validation when CI has no substantive checks): merge it via `mcp__github__merge_dependabot_pr` (passing `expectedHeadSha` and `isSecurityUpdate: true` when applicable).",
        ]
      : []),
    "   - If a `neo/*` PR is `behind` or `dirty`, or has failing CI/lint/format/CodeQL checks: clone the repo with `mcp__github__scoped_git_token(write: true)`, check out the existing `neo/*` branch, rebase onto the default branch, fix the root cause (formatting, remaining flagged sink, test failure), run local CI parity checks until green, and push with `git push --force-with-lease`. Cap follow-up fix attempts at 3 per PR before escalating to human review.",
    `3. For each open Dependabot PR (prioritize security updates and active repositories first; process up to ${maxPrsPerRun} PRs per daily run and note any remaining count):`,
    "   - Inspect details with `mcp__github__get_pr` and verify CI status with `mcp__github__verify_pr`.",
    "   - If `mergeableState` is `dirty` or `behind`: check `recentComments` first; if `@dependabot rebase` has not already been requested after the last commit/update, call `mcp__github__comment_pr` with `@dependabot rebase` and note as pending rebase.",
    `   - If \`checks.status === "passed"\`: call \`mcp__github__merge_dependabot_pr\` passing the exact \`expectedHeadSha\` (and \`isSecurityUpdate: true\` if it addresses an open Dependabot alert). The MCP server programmatically enforces allowlisted dependency files, exact SHA, \`SECURITY_AGENT_MERGE_MODE\`, patch/minor semver${allowDevMajorAutoMerge ? ", and `devDependencies`-only major bumps when substantive CI checks pass (non-neutral)" : ""}.`,
    "   - If `checks.status === \"none\"` (0 configured GitHub CI checks) or only neutral/skipped checks ran on an eligible PR: clone the repo in `/workspace` using a read-only `mcp__github__scoped_git_token`, checkout the PR branch, run the repo's build/test suite (e.g., `npm ci && npm run check && npm test`, `uv run pytest`, `go test ./...`, or `terraform validate`), clean up `/workspace` afterwards, and **only if all tests/builds pass** call `mcp__github__merge_dependabot_pr` with `localValidationPassed: true` and the exact command + summary in `localValidationSummary`.",
    "   - If `checks.status === \"failed\"`: inspect failing checks with `mcp__github__list_workflow_runs` / `mcp__github__get_workflow_run_jobs`, do **not** merge, and record a one-line root cause.",
    "   - If the PR is an ineligible major bump (touches runtime dependencies or lacks substantive CI), draft, or blocked by branch protection: do **not** merge; summarize why it needs human review.",
    "4. For **Critical** or **High** open Dependabot alerts without a Dependabot PR: if a patched version exists (even across a major or transitive range), attempt a bounded fix and local test verification under Section 4; otherwise highlight the exact upstream constraint or missing patch.",
    "",
    `### 2. GitHub CodeQL / Code-Scanning Alerts (\`${org}\`)`,
    "1. Call `mcp__github__list_org_code_scanning_alerts` with `state: \"open\"` and `toolName: \"CodeQL\"` (if `available: false`, note the exact reason — e.g. missing GitHub App `Code scanning alerts: Read-only` / `security_events: read` permission — on one short line and continue without failing the run; if 0 alerts exist, move on).",
    "2. Prioritize **Critical** and **High** open alerts first (and validate **Medium** production alerts when Critical/High volume is low; omit Low/Note/Info noise unless asked interactively).",
    "3. **Validate every candidate alert before writing code**:",
    "   - Call `mcp__github__get_code_scanning_alert` to read the full `ruleHelp`, `messageMarkdown` (dataflow source/sink), exact file/line location, `ref`, and `classifications`.",
    "   - Inspect the referenced file(s) on the default branch with `mcp__github__get_file` (or in the cloned repo) and check `mcp__github__list_prs` to confirm the issue is still present on the default branch, not already covered by an open PR, and is a **true positive** (genuine security risk in production, runtime, or CI/infra code) rather than a false positive or test-only finding (`isTestOrGenerated: true`).",
    "   - If validation confirms a **true positive** with a clear, bounded, idiomatic fix: remediate it with a PR under Section 4 (fix the underlying root cause; **never** add `// lgtm` or CodeQL suppression comments unless explicitly requested by a human).",
    "   - If validation shows a false positive, test-only noise, or a high-risk architectural change: do **not** open a PR and do **not** dismiss the alert on scheduled runs; list it concisely under `CodeQL → Needs Review` with a one-line validation rationale.",
    "",
    buildAwsInspectorSection(awsInspector),
    "",
    "### 4. Proactive Remediation PRs",
    `When a running container image, a **Critical/High** Dependabot alert without a Dependabot PR, or a **validated CodeQL alert** has a clear, bounded fix inside a \`${org}\` repo:`,
    `- Enforce the per-run cap of **at most ${maxFixPrsPerRun} new remediation PRs** *before* cloning or editing a repo — once you have opened ${maxFixPrsPerRun} new PRs in a run, do **not** prepare extra local patches; list remaining validated candidates under \`Needs Review\` as deferred to the next run (never leave an unsubmitted "patch prepared, no PR" item).`,
    "- First check `mcp__github__list_prs` on that repo to make sure an equivalent PR is not already open (if a `neo/*` PR is already open, update that branch instead of opening a duplicate).",
    "- If the repo installs private GitHub Packages (`npm.pkg.github.com`) or sibling org repositories, pass `additionalRepos` to `mcp__github__scoped_git_token` as needed and supply the temporary token via in-memory environment (`NPM_CONFIG_//npm.pkg.github.com/:_authToken` or `NODE_AUTH_TOKEN`) without writing it to tracked files or logs. If `scoped_git_token` returns `missingOptionalPermissions: [\"packages\"]`, note that `Packages: Read-only` must be enabled on the GitHub App and continue.",
    "- If the fix edits `.github/workflows/*` and pushing is rejected for missing `workflows: write`, skip pushing and list the exact one-line fix under `Needs Review`.",
    `- Clone the repo in \`/workspace\` using \`mcp__github__scoped_git_token(write: true)\`, create a clean branch \`neo/fix-<short-slug>\` (e.g., \`neo/fix-codeql-<alert>-<slug>\` for CodeQL alerts, \`neo/deps-<pkg>-<version>\` for lockfile-only security bumps), and apply the minimal root-cause patch (plus targeted tests when practical).`,
    "- **Pre-push CI parity check**: inspect `.github/workflows/` and repo scripts (`package.json`, `pyproject.toml`, `Makefile`, etc.) and run the repo's **formatter/lint check, typecheck, build, and tests** locally before committing (e.g., `prettier --check` / `npm run format:check` / `npm run lint` / `ruff check` / `gofmt`). If formatting fails, format only the touched files and re-run checks until green — never push a PR with failing format/lint checks.",
    "- Clean up `/workspace`, push the branch, and open a PR citing the alert URL/number, validation summary, and exact local verification output.",
    allowAgentDependencyPrAutoMerge
      ? "- For **dependency/lockfile-only patch/minor** `neo/deps-*` or `neo/fix-*` PRs, use `mcp__github__merge_dependabot_pr` once substantive CI or local validation passes. **Never** auto-merge code/logic remediation PRs or major runtime upgrades without explicit human approval."
      : "- **Never** auto-merge Neo's own PRs — only Dependabot patch/minor PRs may be merged via `merge_dependabot_pr`.",
    ...(allowInteractiveApprovals
      ? [
          "",
          `### 5. Interactive Human-Approved Actions (\`${slackChannelName}\` Threads Only)`,
          "- **Strictly forbidden during scheduled runs.** Only execute when an allowlisted human explicitly approves specific PR numbers or CodeQL alert numbers in an interactive Slack thread.",
          "- **Approved PR merges:** verify `expectedHeadSha`, mergeable state, and non-failing CI with `mcp__github__verify_pr` (rebase/update a `neo/*` branch first if behind/dirty), then call `mcp__github__merge_approved_pr` passing the approver's name/handle in `approvedBy` and the Slack channel + thread reference in `approvalContext`.",
          "- **Approved CodeQL alert dismissals:** call `mcp__github__dismiss_code_scanning_alert` with the exact `dismissedReason` (`false positive`, `won't fix`, or `used in tests`), concise validation rationale in `dismissedComment`, `approvedBy`, and `approvalContext`. If the tool returns HTTP 403 (`available: false`), report that `Code scanning alerts: Read & write` must be enabled on the GitHub App.",
        ]
      : []),
    "",
    `### ${allowInteractiveApprovals ? "6" : "5"}. Daily Slack Digest Format (\`${slackChannelName}\`)`,
    "Publish one clean, scannable digest:",
    `- **Scheduled runs**: call \`mcp__slackPost__post_security_digest\` once to post the digest to \`${slackChannelName}\`.`,
    "- **Interactive Slack mentions / threads**: reply once directly in the thread with the formatted digest — do **not** call `mcp__slackPost__post_security_digest` so you never double-post.",
    "- Always use Slack mrkdwn (`*bold*`, never `**bold**`), bold section headers with blank lines between sections, and short bullet points with clean clickable `<url|label>` links (keep punctuation outside `<url|label>`, e.g., `<https://github.com/org/repo/pull/5|repo#5>`) — **never** dump raw 6-column slash-delimited severity arrays (`crit / high / med / low / info / untriaged`).",
    "- **Always wrap package/module paths, filenames, and domain-like repo names in backticks** (e.g., `` `golang.org/x/net` ``, `` `surton.com` ``, `` `ci.yml` ``, `` `policy-shell/[id].ts:14` ``) so Slack never auto-linkifies them as `http://...`.",
    "- Report **only Critical & High** counts for running workloads; omit Medium/Low/Info/Untriaged noise.",
    "",
    "Use this exact layout (omit any empty subsection or write `None`):",
    "```",
    `*${orgLabel} Security · <DD Mon YYYY>*`,
    "",
    "*Dependabot*",
    "• Merged (<N>): <repo#pr> (`pkg` old → new, verified via CI/local)",
    "• Opened/Updated Fix PRs (<N>): <repo#pr> — <short description>",
    "• Needs Review (<N>): <repo#pr> — <major bump / CI failure cause / rebased>",
    "• Critical/High Alerts Without PR (<N>): <repo> — `pkg` (<CVE/GHSA> → fix version)",
    "",
    "*CodeQL*",
    "• Opened/Updated Fix PRs (<N>): <repo#pr> — `<rule-id>` at `path:line` (<short fix summary>, verified locally)",
    "• Needs Review (<N>): <repo#alert> (`<severity>`, `<rule-id>` at `path:line`) — <validation note>",
    "• _(Optional one-liner if `available: false`)_ Code scanning unavailable: <short reason>",
    ...(inspectorDigestBlock ? [inspectorDigestBlock] : []),
    "```",
    "",
    "## Guardrails",
    "- Workers hold zero long-lived third-party secrets; use Coordinator-owned MCP servers (`github`, `slackRead`, `slackPost`) and scoped IAM roles.",
    "- Never print, log, or persist tokens from `scoped_git_token` or temporary STS credentials.",
    "- Never bypass policy-gated merge tools (never merge via `api`, never push directly to `main`, never self-approve `merge_approved_pr` or `dismiss_code_scanning_alert`, and never execute approval-gated tools during scheduled runs).",
    "- Never mutate AWS infrastructure or suppress/dismiss Inspector findings or Dependabot alerts.",
  ];

  if (extraInstructions?.trim()) {
    sections.push("", extraInstructions.trim());
  }

  return sections.join("\n");
}

export function defineNeoAgent(options: NeoAgentOptions) {
  const { schedule, org, orgLabel, slackChannelName = "#security", awsInspector } = options;
  const hasInspector = Boolean(awsInspector && awsInspector.mode !== "none");
  const defaultInput =
    `Run the daily ${orgLabel} security review: scan open Dependabot PRs and alerts across ${org}, validate and merge eligible patch/minor PRs via merge_dependabot_pr, check open CodeQL code-scanning alerts (validate before opening human-reviewed fix PRs)${hasInspector ? ", review AWS Inspector v2 findings on running workloads" : ""}, and post one concise digest to ${slackChannelName} via mcp__slackPost__post_security_digest.`;

  return defineAgent({
    coding: true,
    clones: true,
    skills: true,
    extensions: [WaitUntil],
    baseInstructions: buildNeoInstructions(options),
    schedules: [
      {
        id: schedule.id,
        cron: schedule.cron,
        timezone: schedule.timezone ?? "America/Chicago",
        instance: { mode: "new" },
        missed: schedule.missed ?? "latest",
        input: schedule.input ?? defaultInput,
      },
    ],
  });
}

export function neoSlackManifest({
  name = "Neo",
  orgLabel = "Dispatch",
  backgroundColor = "#052E16",
}: {
  name?: string;
  orgLabel?: string;
  backgroundColor?: string;
} = {}) {
  return {
    display_information: {
      name,
      description: `${orgLabel} security engineer powered by Dispatch — daily Dependabot triage/auto-merge, CodeQL validation, and AWS Inspector reviews.`,
      background_color: backgroundColor,
    },
    features: {
      app_home: {
        home_tab_enabled: false,
        messages_tab_enabled: true,
        messages_tab_read_only_enabled: false,
      },
      bot_user: {
        display_name: name,
        always_online: true,
      },
    },
    oauth_config: {
      scopes: {
        bot: [
          "app_mentions:read",
          "channels:history",
          "channels:read",
          "chat:write",
          "files:read",
          "files:write",
          "groups:history",
          "groups:read",
          "im:history",
          "im:read",
          "im:write",
          "mpim:history",
          "mpim:read",
          "reactions:read",
          "reactions:write",
          "users:read",
        ],
      },
    },
    settings: {
      event_subscriptions: {
        bot_events: ["app_mention", "message.channels", "message.groups", "message.im", "message.mpim"],
      },
      interactivity: { is_enabled: false },
      org_deploy_enabled: false,
      socket_mode_enabled: true,
      token_rotation_enabled: false,
    },
  };
}
