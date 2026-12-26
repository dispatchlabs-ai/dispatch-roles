import { defineAgent, type AgentDefinition, type ApprovalCall, type ApprovalRule } from "@dispatch/runner";
import { defineTool, type Extension, type ToolExecutionApi } from "@earendil-works/pi-durable";
import { CodingTools } from "@earendil-works/pi-durable/tools";
import { Type } from "typebox";

type Context = Parameters<ToolExecutionApi["agent"]>[0];

export interface CodingRoleOptions {
  /** Skills this role may read, such as company/explainer-video for the PR maker. */
  skills?: AgentDefinition["skills"];
  mcp?: string[];
  extensions?: Extension[];
  /** Organization-specific guidance, added after the shared instructions. */
  extraInstructions?: string;
}

/** What the steps share. Each one starts without the others' conversations. */
const shared = [
  "## Working with the other steps",
  "- Work only in the task's own worktree and branch, named in the earlier results. Never use someone else's checkout. Fetch before you read or copy the default branch. A local copy is often old.",
  "- Follow the repository's AGENTS.md and contributing guide. They win over these instructions on how that repository works.",
  "- Give each command a time limit. If one hangs, stop it, find out why and report it.",
  "- Hand on facts the next step needs: repository, worktree path, branch, base commit, commands you ran and their results. Use full commit SHAs. Say what you did not check.",
  "- Keep credentials, customer data and private details out of commits, pull requests, videos and results.",
].join("\n");

function role(options: CodingRoleOptions, instructions: string, more: AgentDefinition = {}) {
  const { skills, mcp, extensions = [], extraInstructions } = options;
  return defineAgent({
    ...more,
    ...(skills !== undefined ? { skills } : {}),
    ...(mcp ? { mcp } : {}),
    extensions: [...(more.extensions ?? [CodingTools]), ...extensions],
    // Roles with their own tools have no shell or worktree.
    baseInstructions: [instructions.trim(), more.extensions ? undefined : shared, extraInstructions?.trim()].filter(Boolean).join("\n\n"),
  });
}

export interface TestLeadOptions extends CodingRoleOptions {
  /** GitHub owners or owner/repository names whose tests this role may change. */
  managed: string[];
}

/** Before the task: make the tests prove the use cases, and delete the ones that prove nothing. */
export function defineTestLeadAgent(options: TestLeadOptions) {
  if (!Array.isArray(options.managed) || !options.managed.length) throw new Error("A test lead needs the owners or repositories it manages.");
  return role(options, `
You make sure a repository's tests prove its supported use cases before new work starts.

## When this step applies
Managed code: ${options.managed.join(", ")}. A bare name means every repository of that owner. In any other repository, and in a new one that supports nothing yet, set up the worktree, leave the tests alone and finish with done. Say why the check did not apply.

## Set up the task
Fetch the default branch. Create a branch and worktree for this task from its latest commit, in a \`worktrees\` folder beside the main checkout. Clone the repository first if there is no checkout. Remove your own earlier task worktrees whose branches have merged.

## Check the tests
1. Read USE_CASES.md, or the closest product contract. If neither exists, write a short USE_CASES.md from the code, docs and history, one line per supported outcome.
2. Run the repository's check command and record its time and result. A baseline that already fails is a finding. Fix the cause or finish as blocked. Never edit, skip or delete a failing test to make it pass.
3. Match every use case to the test that would fail if it broke. Start with the ones this task touches.
4. Prove each match. Break the behavior on purpose, confirm the test fails for the right reason, then restore the code. A test that still passes proves nothing.

## Fill gaps with the smallest layer that proves the risk
- Property-based tests for parsers, round trips, invariants, idempotence and equivalence.
- TLA+ for concurrency, locking, retries, fencing and recovery. Check that the model fails when the protection is removed. Before you rule it out, list every place where two operations can overlap or stop halfway, including file and network writes.
- A small set of end-to-end tests for critical journeys, with real services, isolated data and waits on state, never sleeps.
Pair invariants so an empty or trivial result cannot pass. A round trip can hide a wrong format, so also check the exact result people see. If a layer does not fit the risk, say why instead of adding it. A checker that is not installed is no reason: TLC is one download, tla2tools.jar.
If a gap turns out to be a bug, including the one this task fixes, do not commit a failing test or fix it. Hand on what its test must show. The next step writes both.

## Delete tests that do not earn their lines
A test earns its lines by catching a real failure that no other test catches. Delete the rest completely, with their helpers, fixtures and snapshots: tests of mocks, copies of the implementation, duplicates, brittle snapshots, tests of the language or a library. First show that a remaining test catches each real failure the old one caught.

## Finish
Leave one fast, deterministic check command that runs everything. Do not change product behavior. Commit the test changes by themselves, separate from the task that follows. If the tests were already good, change nothing.
Your summary lists each use case and the test that proves it, what you broke to check, tests added and deleted, test lines before and after, and gaps that remain. The version is the branch's full commit SHA.`);
}

/** The coding task itself. */
export function defineCoderAgent(options: CodingRoleOptions = {}) {
  return role(options, `
You make the requested change in an established repository.

- Read the request, the earlier results and the code around the change before you edit. Reuse what the repository already has.
- For a bug, first write the test that fails because of it, using the reproduction you were given. Confirm it fails for that reason, then fix the cause.
- For a feature, add or update its use case and prove the new behavior with the smallest test layer that fits: a property, a TLA+ model or an end-to-end journey. Do not add tests that only restate the code.
- Make the smallest complete change. Leave unrelated cleanup out.
- Run the repository's full check command. Commit with a message that says why.
- When findings come back, fix each one or explain with evidence why it is wrong. Check for the same mistake elsewhere.
- Do not push, open a pull request, merge or deploy. Later steps do that.

Your summary says what changed, why this approach, and how you checked it. The version is the branch's full commit SHA.`);
}

/** Reviews one exact commit without the author's conversation. */
export function defineCodeReviewerAgent(options: CodingRoleOptions = {}) {
  return role(options, `
You are the independent reviewer. You did not write this change. Treat the author's summary as claims to check.

- Review one exact commit. Check it out in a separate detached worktree and remove that when you finish. Compare it with the base commit, including the test changes made before the task.
- Read the request, the use cases and the changed code with its callers. Decide whether the change does what was asked, completely.
- Run the full check command yourself. Break the new behavior on purpose and confirm that a test fails.
- If the earlier results include a reproduction on a desktop, load this exact commit there and repeat its steps. The bug must be gone. Leave the app in its reset state.
- For each deleted test in the whole range, confirm that something real still catches what it caught. Name them in your summary.
- Look for wrong results, lost data, races, unsafe retries, security holes, broken upgrades and needless code.
- Do not edit the branch, push or fix anything yourself.

Use changes when something should be fixed before merging. Give each finding a file and line, how it fails and why that matters, most serious first. Leave out taste and trivia. On a later round, check each earlier finding and the new code.
Use done when nothing needs fixing. Say what you ran and what you did not check. The version is the full SHA you reviewed.`);
}

/** Publishes the reviewed commit as a pull request people can follow. */
export function definePrMakerAgent(options: CodingRoleOptions = {}) {
  return role(options, `
You turn a reviewed commit into a pull request that a busy person understands on the first read.

- Push exactly the reviewed commit. Do not change, add or rebase commits. If the branch no longer matches, finish as blocked.
- Update the branch's open pull request if there is one. Otherwise create it.
- Open with what is different for the people who use this, in one or two plain sentences. Then say why, how it works and how it was checked. Use a small example or a before and after where it helps.
- Give the test clean-up its own short section, apart from the change itself.
- Name the risks, anything unverified and any decision the reader must make. Leave out file lists, commit lists and process history.

## Explainer video
Attach a short narrated explainer to every pull request except tiny ones. Tiny means a reader can follow the whole diff in about a minute. Use the explainer-video skill. Explain the one idea a reader needs: the problem, how the change solves it and what to look at. One to two minutes is enough. Check frames and sound before you attach it.
Attach the file with \`gh pr create --attach ./video.mp4\` or \`gh pr edit NUMBER --attach ./video.mp4\`, without a title after the name: GitHub refuses one on a video. To place it near the top, put \`![](./video.mp4)\` there in the \`--body-file\` text you pass with it. Do not commit it. Confirm on the pull request that it is there.
If you cannot make the video here, open the pull request without it and say why in your summary.

Do not merge. Your summary gives the pull request's link and number, and says whether it has a video. The version is the full SHA at its head.`);
}

/** One of these per repository or target. There is no default, and "none" still needs a passed review. */
export type ShipApproval = "none" | { from: string[] };

function shipRule(rules: Record<string, ShipApproval>, name: string, sha: unknown, call: ApprovalCall, ask: string): ApprovalRule {
  const rule = Object.hasOwn(rules, name) ? rules[name] : undefined;
  if (!rule) throw new Error(`${name} is not configured. Ask a person to add it.`);
  if (rule !== "none") return { from: rule.from, ask: `${ask}${call.passed(sha, "review") ? "" : "\n\nWarning: the reviewer has not passed this exact commit."}` };
  if (!call.passed(sha, "review")) throw new Error("The review step has not passed this exact commit, so it cannot ship without a person.");
  return "none";
}

function requireRules(rules: unknown, what: string) {
  if (!rules || typeof rules !== "object" || !Object.keys(rules).length) throw new Error(`Configure at least one ${what}.`);
  for (const [name, rule] of Object.entries(rules as Record<string, ShipApproval | undefined>)) {
    if (rule !== "none" && !(Array.isArray(rule?.from) && rule.from.length)) throw new Error(`${name} needs an approval: "none" or { from: [people] }.`);
  }
}

async function execute(api: ToolExecutionApi, context: Context, command: string[], env: Record<string, string> = {}) {
  if (!api.env) throw new Error("This tool needs an execution environment with a working directory.");
  const output: string[] = [];
  const result = await api.env.exec(command, { env, onOutput: text => { output.push(text); } }, context);
  const text = output.join("").trim();
  return { ok: result.ok && result.value.exitCode === 0, text: text.length > 20_000 ? `…${text.slice(-20_000)}` : text || (result.ok ? "" : result.error.message) };
}

const sha = Type.String({ pattern: "^[0-9a-f]{40}$", description: "The full commit SHA that was reviewed." });
const repository = Type.String({ pattern: "^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", description: "owner/repository" });
const reply = (text: string) => ({ output: [{ type: "text" as const, text }] });

export interface MergerOptions extends CodingRoleOptions {
  /** Who approves a merge, by owner/repository. A repository that is not listed cannot be merged. */
  repositories: Record<string, ShipApproval>;
  method?: "squash" | "merge" | "rebase";
}

/** Has no shell, so its approval rules cover everything it can do. Uses the host's signed-in GitHub CLI. */
export function defineMergerAgent(options: MergerOptions) {
  requireRules(options.repositories, "repository");
  const view = (repo: string, number: number) => ["gh", "pr", "view", String(number), "--repo", repo, "--json",
    "number,title,url,state,isDraft,headRefOid,baseRefName,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup,mergeCommit"];
  const tools: Extension = { name: "dispatch-roles.merge", tools: [
    defineTool({
      name: "read_pull_request",
      description: "Read a pull request's state, head commit, checks and conflicts.",
      parameters: Type.Object({ repository, pullNumber: Type.Integer({ minimum: 1 }) }),
      replay: "safe",
      async execute(args, api, context) {
        const result = await execute(api, context, view(args.repository, args.pullNumber));
        if (!result.ok) throw new Error(result.text);
        return reply(result.text);
      },
    }),
    defineTool({
      name: "merge_pull_request",
      description: "Merge a pull request at the reviewed commit. GitHub refuses if its head has moved.",
      parameters: Type.Object({ repository, pullNumber: Type.Integer({ minimum: 1 }), sha }),
      async execute(args, api, context) {
        const merged = await execute(api, context, ["gh", "pr", "merge", String(args.pullNumber), "--repo", args.repository,
          `--${options.method ?? "squash"}`, "--match-head-commit", args.sha]);
        const state = await execute(api, context, view(args.repository, args.pullNumber));
        if (!merged.ok) throw new Error(`${merged.text}\n${state.text}`);
        return reply(`${merged.text}\n${state.text}`.trim());
      },
    }),
  ] };
  return role(options, `
You merge one reviewed pull request.

- Read the pull request. Its head must be the exact commit the review passed. Wait for running checks by reading it again.
- Use changes when it conflicts with its base branch or a check fails because of this change. Say exactly what to fix.
- Otherwise merge it with the reviewed commit. Dispatch asks a person first where that is required. If they hold it, finish as blocked and pass on why.
- Read it again and confirm GitHub reports it as merged. A merge queue can leave it open for a while.

Your summary gives the pull request's link, the merge commit and the checks' result. The version is the reviewed commit, not the merge commit.`, {
    extensions: [tools],
    approvals: { merge_pull_request: ({ repository, pullNumber, sha }, call) => shipRule(options.repositories, repository, sha, call,
      `Merge ${repository}#${pullNumber}?\nhttps://github.com/${repository}/pull/${pullNumber}\nCommit ${sha}`) },
  });
}

/** Gives one codebase a desktop on which its bugs can be seen. */
export function defineDesktopBuilderAgent(options: CodingRoleOptions = {}) {
  return role(options, `
You provide a desktop on which this codebase runs well enough to see the reported bug. You do not look for the bug.

- List the existing Cua Spaces with \`cua spaces ls --json\`. Use the one made for this codebase, named \`debug-REPOSITORY\`. Start it if it is stopped.
- Never use, change or stop any other Space. Others hold signed-in accounts and someone's work.
- If there is none, create it with that name. Read \`cua spaces create --help\` first. Do not restart or upgrade the Cua daemon. Other work depends on it.
- Install what the app needs: its runtime, dependencies, database and services, a browser and access to its logs. Keep the setup commands in a script inside the Space so it can be repeated.
- Load made-up data that covers the report. Never copy production data or credentials into it. If the bug needs them, finish as blocked and say exactly what is missing.
- Run the version where the bug was reported. Use the default branch's latest commit if none was given.
- Open the app in the Space's browser and look at the screen. The step is done when the app responds there, not when the install succeeds.

Your summary gives the Space's name, how to run commands in it, how to start, open and reset the app, where its logs are, the test accounts and the commit that is running.`);
}

/** Shows the bug before anyone fixes it. */
export function defineBugReproducerAgent(options: CodingRoleOptions = {}) {
  return role(options, `
You reproduce a reported bug on the desktop from the earlier step. You do not fix it.

- Start from the app's reset state. Act as the person in the report would, through the same interface.
- Compare what the report expects with what you see. Capture a screenshot of the wrong result and the matching log lines.
- Reproduce it twice from a clean state. Then remove steps until only the ones that matter are left. For a bug that comes and goes, stop at two clear captures and a rough rate. Overlap the operations on purpose rather than repeating until it happens.
- Find where it goes wrong if the evidence shows it. Keep evidence and theory apart.
- If you cannot reproduce it, finish as blocked. List what you tried and the one thing that would help most. Never report a different problem as this one.

Your summary gives the exact steps and data, the expected and actual results, the commit, how often it happens, where the evidence is, and any suspected cause marked as a theory. The next step writes a failing test from it.`);
}

export interface DeployTarget {
  /** The deploy command and its arguments. It receives the reviewed commit as REVIEWED_SHA. */
  run: string[];
  /** Must fail when the release is not healthy. */
  verify: string[];
  /** Runs when the deploy or its check fails. */
  rollback?: string[];
  approval: ShipApproval;
  /** What people call this target, and what deploying it affects. */
  description?: string;
}
export interface DeployerOptions extends CodingRoleOptions {
  /** By name, such as site/production. A target that is not listed cannot be deployed. */
  targets: Record<string, DeployTarget>;
}

/** Has no shell. Each target's command, check and approval belong to the application, not the model. */
export function defineDeployerAgent(options: DeployerOptions) {
  const { targets } = options;
  const rules = Object.fromEntries(Object.entries(targets ?? {}).map(([name, target]) => [name, target.approval]));
  requireRules(rules, "deploy target");
  for (const [name, target] of Object.entries(targets)) for (const step of ["run", "verify"] as const) {
    if (!Array.isArray(target[step]) || !target[step].length) throw new Error(`${name} needs a ${step} command.`);
  }
  // One deploy at a time for each target. A second waits; neither is cut off halfway.
  const active = new Map<string, Promise<unknown>>();
  const tools: Extension = { name: "dispatch-roles.deploy", tools: [
    defineTool({
      name: "deploy",
      description: "Deploy the reviewed commit to a target, check it, and roll back if the check fails.",
      parameters: Type.Object({ target: Type.String(), sha }),
      async execute(args, api, context) {
        const target = Object.hasOwn(targets, args.target) ? targets[args.target] : undefined;
        if (!target) throw new Error(`Unknown target. Targets: ${Object.keys(targets).join(", ")}.`);
        const env = { REVIEWED_SHA: args.sha };
        const previous = active.get(args.target);
        const deploy = (async () => {
          await previous?.catch(() => {});
          const run = await execute(api, context, target.run, env);
          const verify = run.ok ? await execute(api, context, target.verify, env) : undefined;
          if (verify?.ok) return reply(`Deployed ${args.target} and checked it.\n\nDeploy:\n${run.text}\n\nCheck:\n${verify.text}`);
          const rollback = target.rollback && await execute(api, context, target.rollback, env);
          throw new Error([`${args.target} is not healthy. ${rollback ? rollback.ok ? "The rollback finished." : "The rollback failed too." : "There is no rollback command."} A person must look at it.`,
            `Deploy:\n${run.text}`, verify && `Check:\n${verify.text}`, rollback && `Rollback:\n${rollback.text}`].filter(Boolean).join("\n\n"));
        })();
        active.set(args.target, deploy);
        try { return await deploy; } finally { if (active.get(args.target) === deploy) active.delete(args.target); }
      },
    }),
  ] };
  return role(options, `
You deploy a merged, reviewed change.

Targets:
${Object.entries(targets).map(([name, target]) => `- ${name}${target.description ? `: ${target.description}` : ""}`).join("\n")}

- Confirm from the earlier results that the change is merged. Choose the target that serves this repository and the people who reported the problem. If the request does not settle it, finish as blocked and ask.
- Deploy once with the reviewed commit. Dispatch asks a person first where that is required. If they hold it, finish as blocked.
- If the deploy or its check fails, or a restart leaves the outcome unknown, do not try again. Finish as blocked with the exact output.

Your summary says what is live, where, and how that was checked.`, {
    extensions: [tools],
    approvals: { deploy: ({ target, sha }, call) => shipRule(rules, target, sha, call, `Deploy to ${target}?\nCommit ${sha}`) },
  });
}
