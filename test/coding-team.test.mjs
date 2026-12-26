import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/chord/context";
import { NodeExecutionEnv } from "@earendil-works/pi-durable/env/node";
import { parse } from "yaml";
import * as team from "../dist/coding-team.js";

const sha = "a".repeat(40);
const other = "b".repeat(40);
/** A run whose review step passed one commit. */
const reviewed = { workflow: "coding", step: "ship", passed: (version, step) => version === sha && (step === undefined || step === "review") };
const people = { from: ["slack:U0EXAMPLE"] };
const tool = (agent, name) => agent.extensions.flatMap(extension => extension.tools ?? []).find(item => item.name === name);

test("a merge or deploy ships alone only for a listed place and the exact reviewed commit", () => {
  const merge = team.defineMergerAgent({ repositories: { "acme/docs": "none", "acme/app": people } }).approvals.merge_pull_request;
  const deploy = team.defineDeployerAgent({ targets: {
    docs: { run: ["true"], verify: ["true"], approval: "none" }, app: { run: ["true"], verify: ["true"], approval: people },
  } }).approvals.deploy;
  const place = { merge: name => ({ repository: `acme/${name}`, pullNumber: 7 }), deploy: name => ({ target: name }) };
  for (const [rule, at] of [[merge, place.merge], [deploy, place.deploy]]) {
    assert.equal(rule({ ...at("docs"), sha }, reviewed), "none");
    for (const wrong of [other, undefined, "", sha.slice(0, 7)]) assert.throws(() => rule({ ...at("docs"), sha: wrong }, reviewed), /has not passed this exact commit/);
    assert.throws(() => rule({ ...at("unlisted"), sha }, reviewed), /not configured/);
    assert.throws(() => rule({ ...at("constructor"), sha }, reviewed), /not configured/);
    assert.deepEqual(rule({ ...at("app"), sha }, reviewed).from, people.from);
    assert.doesNotMatch(rule({ ...at("app"), sha }, reviewed).ask, /Warning/);
    assert.match(rule({ ...at("app"), sha: other }, reviewed).ask, /Warning: the reviewer has not passed/);
  }
});

test("a missing approval or command fails when the agent loads", () => {
  assert.throws(() => team.defineMergerAgent({ repositories: {} }), /at least one repository/);
  assert.throws(() => team.defineMergerAgent({ repositories: { "acme/app": undefined } }), /needs an approval/);
  assert.throws(() => team.defineDeployerAgent({ targets: { app: { run: ["true"], verify: ["true"] } } }), /needs an approval/);
  assert.throws(() => team.defineDeployerAgent({ targets: { app: { run: ["true"], approval: "none" } } }), /needs a verify command/);
  assert.throws(() => team.defineTestLeadAgent({ managed: [] }), /owners or repositories/);
});

test("the agents that ship have no shell or file tools", () => {
  const agents = [team.defineMergerAgent({ repositories: { "acme/app": people } }),
    team.defineDeployerAgent({ targets: { app: { run: ["true"], verify: ["true"], approval: people } } })];
  assert.deepEqual(agents.map(agent => agent.extensions.flatMap(extension => extension.tools ?? []).map(item => item.name)),
    [["read_pull_request", "merge_pull_request"], ["deploy"]]);
});

test("a deploy is checked, rolled back on failure and never overlaps another to the same target", async t => {
  const folder = await mkdtemp(join(tmpdir(), "deploy-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const log = join(folder, "log");
  await writeFile(log, "");
  const say = (word, then = "") => ["bash", "-c", `echo "${word} $REVIEWED_SHA" >> ${log}; sleep 0.1; echo "${word} end" >> ${log}; ${then}`];
  const agent = team.defineDeployerAgent({ targets: {
    good: { run: say("run"), verify: say("verify"), approval: "none" },
    sick: { run: say("run"), verify: say("verify", "exit 3"), rollback: say("rollback"), approval: "none" },
  } });
  const api = { env: new NodeExecutionEnv({ cwd: folder }) };
  const deploy = target => tool(agent, "deploy").execute({ target, sha }, api, context);
  const lines = async () => (await readFile(log, "utf8")).trim().split("\n");
  await Promise.all([deploy("good"), deploy("good"), deploy("good")]);
  const once = [`run ${sha}`, "run end", `verify ${sha}`, "verify end"];
  assert.deepEqual(await lines(), [...once, ...once, ...once]);
  await writeFile(log, "");
  await assert.rejects(deploy("sick"), /sick is not healthy\. The rollback finished\./);
  assert.deepEqual(await lines(), [...once, `rollback ${sha}`, "rollback end"]);
  await assert.rejects(deploy("elsewhere"), /Unknown target/);
});

test("the workflows name each step once and use the agents this package defines", async () => {
  const read = async name => parse(await readFile(new URL(`../workflows/${name}.yaml`, import.meta.url), "utf8")).steps;
  const coding = await read("coding");
  const debugging = await read("debugging");
  assert.deepEqual(coding.map(step => Object.keys(step)[0]), ["level-set", "code", "review", "pr", "merge"]);
  assert.deepEqual(debugging.map(step => Object.keys(step)[0]), ["desktop", "reproduce", "workflow", "deploy"]);
  assert.equal(debugging[2].workflow, "coding");
});
