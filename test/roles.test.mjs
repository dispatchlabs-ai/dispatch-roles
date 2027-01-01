import assert from "node:assert/strict";
import test from "node:test";
import {
  VALID_CODE_SCANNING_DISMISSAL_REASONS,
  classifyCodeScanningError,
  classifyDependabotBump,
  evaluateApprovedPrMerge,
  evaluateDependabotPrMerge,
  isAlertDismissalApiCall,
  isAllowedDependabotFile,
  isDevDependenciesOnlyPackageJsonChange,
  isValidHumanApprover,
  parseCodeScanningSeverities,
  summarizeCodeScanningAlert,
} from "@dispatch/mcp/github";
import { slackPostTools } from "@dispatch/mcp/slack";
import { selectWikiCluster } from "@dispatch/mcp/wiki";
import { buildNeoInstructions, defineNeoAgent, neoSlackManifest } from "../dist/neo.js";
import { defineWikiEditorAgent } from "../dist/wiki-editor.js";
import { defineVideoCreatorAgent, defineVideoReviewerAgent } from "../dist/video-creator.js";
import { BUNDLED_ROLE_SKILLS, getRoleSkillPath, readRoleSkill } from "../dist/skills.js";

test("defineNeoAgent produces valid Dispatch agent definition with CodeQL, Dependabot, and Inspector instructions", () => {
  const def = defineNeoAgent({
    org: "dispatchlabs-ai",
    orgLabel: "DispatchWorks",
    slackChannelId: "C0BBPFE3DED",
    slackChannelName: "#dispatch-security",
    schedule: { id: "dispatch-daily-security-review", cron: "0 8 * * *" },
    awsInspector: {
      mode: "hybrid",
      localAccountId: "032296416052",
      localCluster: "surton-dispatch",
      localEcrPrefix: "dispatch",
      crossAccountId: "860431266382",
    },
  });

  assert.equal(def.coding, true);
  assert.equal(def.clones, true);
  assert.equal(def.skills, true);
  assert.equal(def.schedules?.length, 1);
  assert.equal(def.schedules?.[0].id, "dispatch-daily-security-review");
  assert.match(def.baseInstructions ?? "", /list_org_code_scanning_alerts/);
  assert.match(def.baseInstructions ?? "", /list_open_neo_prs/);
  assert.match(def.baseInstructions ?? "", /merge_dependabot_pr/);
  assert.match(def.baseInstructions ?? "", /merge_approved_pr/);
  assert.match(def.baseInstructions ?? "", /dismiss_code_scanning_alert/);
  assert.match(def.baseInstructions ?? "", /Strictly forbidden during scheduled runs/);
  assert.match(def.baseInstructions ?? "", /860431266382/);
  assert.match(def.baseInstructions ?? "", /do \*\*not\*\* call `mcp__slackPost__post_security_digest`/);
  assert.match(def.baseInstructions ?? "", /Pre-push CI parity check/);
  assert.match(def.baseInstructions ?? "", /golang\.org\/x\/net/);
  assert.match(def.baseInstructions ?? "", /patch prepared, no PR/);
});

test("buildNeoInstructions supports mode=none for clients without AWS Inspector", () => {
  const text = buildNeoInstructions({
    org: "example-org",
    orgLabel: "Example",
    slackChannelId: "C0123456789",
    schedule: { id: "daily-sec", cron: "0 9 * * *" },
    awsInspector: { mode: "none" },
  });
  assert.match(text, /AWS Inspector is not configured/);
  assert.doesNotMatch(text, /\*AWS Inspector \(Running Workloads Only\)\*/);
});

test("neoSlackManifest generates Socket Mode bot manifest with chat:write", () => {
  const manifest = neoSlackManifest({ orgLabel: "Surton" });
  assert.equal(manifest.display_information.name, "Neo");
  assert.equal(manifest.settings.socket_mode_enabled, true);
  assert.ok(manifest.oauth_config.scopes.bot.includes("chat:write"));
});

test("defineWikiEditorAgent preserves durable state kind and schedules", () => {
  const def = defineWikiEditorAgent({
    wikiName: "Surton",
    wikiUrl: "https://wiki.surton.com",
    stateKind: "surton.wiki-editor-state",
    extensionName: "surton.wiki-editor",
    schedule: { id: "surton-wiki-edit-pass", cron: "15 2,14 * * *", timezone: "America/New_York" },
  });
  assert.equal(def.skills, true);
  assert.equal(def.clones, true);
  assert.equal(def.schedules?.[0].id, "surton-wiki-edit-pass");
  assert.match(def.baseInstructions ?? "", /wiki_inventory_cluster/);
});

test("@dispatch/mcp/github Dependabot policy and CodeQL helpers work end-to-end", () => {
  const SHA = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2";
  const bump = classifyDependabotBump({
    title: "Bump semver",
    body: "Updates `semver` from 7.5.4 to 7.8.6\n<details>bump foo from 1.0.0 to 2.0.0</details>",
  });
  assert.equal(bump.bump, "minor");

  const decision = evaluateDependabotPrMerge({
    mode: "auto-merge-patch-minor",
    pr: {
      state: "open",
      draft: false,
      merged: false,
      mergeable_state: "clean",
      title: "Bump vite from 6.1.0 to 6.2.1",
      user: { login: "dependabot[bot]" },
      head: { ref: "dependabot/npm_and_yarn/vite-6.2.1", sha: SHA },
    },
    files: [{ filename: "package.json" }, { filename: "package-lock.json" }],
    verification: { mergeableState: "clean", checks: { status: "passed", summary: "2/2 passed" } },
    expectedHeadSha: SHA,
  });
  assert.equal(decision.allowed, true);
  assert.equal(isAllowedDependabotFile("src/index.ts", "dependabot/npm_and_yarn/vite-6.2.1"), false);

  assert.deepEqual(parseCodeScanningSeverities("critical, high"), ["critical", "high"]);
  assert.equal(isAlertDismissalApiCall("PATCH", "/repos/org/r/code-scanning/alerts/5"), true);
  assert.equal(isAlertDismissalApiCall("PATCH", "/repos/org/r/dependabot/alerts/9"), true);
  assert.equal(classifyCodeScanningError({ status: 403 }, { org: "org" })?.reason, "permission_or_plan_unavailable");
  const alert = summarizeCodeScanningAlert({
    number: 6,
    state: "open",
    rule: { id: "js/clear-text-logging", security_severity_level: "high", tags: ["external/cwe/cwe-312"] },
    tool: { name: "CodeQL" },
    most_recent_instance: { location: { path: "src/app.ts", start_line: 12 }, classifications: [] },
  }, "demo");
  assert.deepEqual(alert.cweIds, ["CWE-312"]);
  assert.equal(alert.isTestOrGenerated, false);

  // Broadened auto-merge: Neo lockfile-only patch/minor PRs + devDependencies-only major bumps
  const arrowBump = classifyDependabotBump({ title: "fix(deps): bump cron-parser 5.9.0 → 5.10.1" });
  assert.equal(arrowBump.bump, "minor");

  const agentDepAllowed = evaluateDependabotPrMerge({
    mode: "auto-merge-patch-minor",
    allowAgentDependencyPrs: true,
    pr: {
      state: "open",
      draft: false,
      merged: false,
      mergeable_state: "clean",
      title: "fix(deps): bump cron-parser 5.9.0 → 5.10.1",
      user: { login: "dispatchworks[bot]" },
      head: { ref: "neo/fix-cron-parser-5-10-1", sha: SHA },
    },
    files: [{ filename: "package-lock.json" }],
    verification: { mergeableState: "clean", checks: { status: "passed", substantivePassed: 1, summary: "1/1 passed" } },
    expectedHeadSha: SHA,
  });
  assert.equal(agentDepAllowed.allowed, true);
  assert.equal(agentDepAllowed.isAgentDependencyPr, true);

  const agentCodeBlocked = evaluateDependabotPrMerge({
    mode: "auto-merge-patch-minor",
    allowAgentDependencyPrs: true,
    pr: {
      state: "open",
      draft: false,
      merged: false,
      mergeable_state: "clean",
      title: "fix(deps): bump cron-parser 5.9.0 → 5.10.1",
      user: { login: "dispatchworks[bot]" },
      head: { ref: "neo/fix-cron-parser-5-10-1", sha: SHA },
    },
    files: [{ filename: "package-lock.json" }, { filename: "src/app.ts" }],
    verification: { mergeableState: "clean", checks: { status: "passed", substantivePassed: 1, summary: "1/1 passed" } },
    expectedHeadSha: SHA,
  });
  assert.equal(agentCodeBlocked.allowed, false);

  assert.equal(
    isDevDependenciesOnlyPackageJsonChange(
      JSON.stringify({ dependencies: { react: "18.2.0" }, devDependencies: { eslint: "^8.0.0" } }),
      JSON.stringify({ dependencies: { react: "18.2.0" }, devDependencies: { eslint: "^10.0.0" } }),
    ),
    true,
  );
  assert.equal(
    isDevDependenciesOnlyPackageJsonChange(
      JSON.stringify({ dependencies: { eslint: "^8.0.0" }, devDependencies: { prettier: "3.0.0" } }),
      JSON.stringify({ dependencies: { eslint: "^10.0.0" }, devDependencies: { prettier: "3.0.0" } }),
    ),
    false,
  );

  const devMajorNeutralBlocked = evaluateDependabotPrMerge({
    mode: "auto-merge-patch-minor",
    allowDevMajor: true,
    devDependenciesOnly: true,
    pr: {
      state: "open",
      draft: false,
      merged: false,
      mergeable_state: "clean",
      title: "Bump eslint from 8.57.0 to 10.0.0",
      user: { login: "dependabot[bot]" },
      head: { ref: "dependabot/npm_and_yarn/eslint-10.0.0", sha: SHA },
    },
    files: [{ filename: "package.json" }, { filename: "package-lock.json" }],
    verification: { mergeableState: "clean", checks: { status: "passed", substantivePassed: 0, summary: "1/1 neutral" } },
    expectedHeadSha: SHA,
  });
  assert.equal(devMajorNeutralBlocked.allowed, false);

  const devMajorSubstantiveAllowed = evaluateDependabotPrMerge({
    mode: "auto-merge-patch-minor",
    allowDevMajor: true,
    devDependenciesOnly: true,
    pr: {
      state: "open",
      draft: false,
      merged: false,
      mergeable_state: "clean",
      title: "Bump eslint from 8.57.0 to 10.0.0",
      user: { login: "dependabot[bot]" },
      head: { ref: "dependabot/npm_and_yarn/eslint-10.0.0", sha: SHA },
    },
    files: [{ filename: "package.json" }, { filename: "package-lock.json" }],
    verification: { mergeableState: "clean", checks: { status: "passed", substantivePassed: 2, summary: "2/2 passed" } },
    expectedHeadSha: SHA,
  });
  assert.equal(devMajorSubstantiveAllowed.allowed, true);

  // Interactive human-approved merge & CodeQL dismissal guardrails
  assert.equal(isValidHumanApprover("neo", "scheduled run").ok, false);
  assert.equal(isValidHumanApprover("ben", "#security thread 1798814094.353309").ok, true);
  assert.equal(
    evaluateApprovedPrMerge({
      pr: { state: "open", draft: false, merged: false, mergeable_state: "clean", head: { sha: SHA } },
      verification: { mergeableState: "clean", checks: { status: "passed", substantivePassed: 2 } },
      expectedHeadSha: SHA,
      approvedBy: "ben",
      approvalContext: "#security thread 1798814094.353309",
    }).allowed,
    true,
  );
  assert.equal(VALID_CODE_SCANNING_DISMISSAL_REASONS.has("false positive"), true);
  assert.match(classifyCodeScanningError({ status: 403 }, { org: "org", forWrite: true })?.message ?? "", /security_events: write/);
});

test("@dispatch/mcp/slack slackPostTools enforces channel allowlist and @dispatch/mcp/wiki selects clusters", async () => {
  const [tool] = slackPostTools({
    token: "xoxb-test",
    defaultChannel: "C0ALLOWED",
    allowedChannels: ["C0ALLOWED"],
    fetchImpl: async () => new Response(JSON.stringify({ ok: true, channel: "C0ALLOWED", ts: "123.456" }), { status: 200 }),
  });

  const blocked = await tool.handler({ channel: "C0OTHER", text: "hello" });
  assert.equal(blocked.isError, true);

  const ok = await tool.handler({ text: "digest" });
  assert.notEqual(ok.isError, true);

  const cluster = selectWikiCluster([
    { id: "big", topic: "Ops", chars: 40000, related: ["neighbor"] },
    { id: "neighbor", topic: "Ops", chars: 12000 },
    { id: "wiki-curation-log", topic: "Ops", chars: 99999 },
  ]);
  assert.equal(cluster.seed, "big");
  assert.deepEqual(cluster.cluster.map(a => a.id), ["big", "neighbor"]);
});

test("defineVideoCreatorAgent and defineVideoReviewerAgent build paired production and review definitions", () => {
  const creator = defineVideoCreatorAgent({
    ownerName: "Gauge",
    orgLabel: "TurnTech",
    skills: ["company/tts-explainer-video"],
    narrationGuidance: "Use mcp__videoNarration__synthesize_narration with Juniper.",
  });
  assert.equal(creator.coding, true);
  assert.deepEqual(creator.skills, ["company/tts-explainer-video"]);
  assert.match(creator.baseInstructions ?? "", /Never self-approve/);
  assert.match(creator.baseInstructions ?? "", /synthesize_narration/);

  const reviewer = defineVideoReviewerAgent({
    ownerName: "Gauge",
    orgLabel: "TurnTech",
  });
  assert.equal(reviewer.coding, true);
  assert.match(reviewer.baseInstructions ?? "", /SHA-256 hash/);
  assert.match(reviewer.baseInstructions ?? "", /never mutate production source/);
});

test("bundled role skills resolve and load cleanly", () => {
  assert.deepEqual([...BUNDLED_ROLE_SKILLS], ["edit-wiki", "narrated-demo", "aws-architecture-diagram"]);
  for (const name of BUNDLED_ROLE_SKILLS) {
    assert.ok(getRoleSkillPath(name).endsWith(`/skills/${name}/SKILL.md`));
    const content = readRoleSkill(name);
    assert.match(content, new RegExp(`^---[\\s\\S]*name:\\s*${name}`));
  }
});
