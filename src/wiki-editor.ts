import { defineAgent, RequestCompletion } from "@dispatch/runner";
import { defineDoc, defineExtension, defineTool, hook, section, ToolTask } from "@earendil-works/pi-durable";
import type { JsonObject } from "@earendil-works/pi-durable";

const DEFAULT_READ_ONLY_WIKI_TOOL =
  /^mcp__wiki__wiki_(?:read|search|history|preview|catalog|topics|questions|trace|traceSearch|traces|file)(?:_[0-9a-f]{8})?$/;

const WORKER_BLOCKED_TOOLS = new Set([
  "clone_agent",
  "wait_for_child",
  "steer_child",
  "cancel_child",
  "message_agent",
  "wait_for_agent",
  "message_status",
  "agent_instances",
  "wiki_editor_history",
  "wiki_editor_checkpoint",
  "mcp__wikiCuration__wiki_inventory_cluster",
]);

interface CurationPass extends JsonObject {
  at: number;
  articleIds: string[];
  createdIds: string[];
  deletedIds: string[];
  charsBefore: number | null;
  charsAfter: number | null;
  summary: string;
}

interface EditorStateDoc extends JsonObject {
  passes: CurationPass[];
  curatedAt: Record<string, number>;
}

const jsonOutput = (value: unknown) => ({
  output: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
});

async function isWorkerConversation(api: any, ctx: any): Promise<boolean> {
  if (ctx?.parentConversationId || ctx?.isClone) return true;
  if (typeof api.conversation === "function") {
    const conv = await api.conversation(api.conversationId, ctx);
    return Boolean(conv?.owner);
  }
  return false;
}

export interface WikiEditorExtensionOptions {
  /** Durable Pi state kind — preserve existing kind (e.g. "surton.wiki-editor-state") to retain history. */
  stateKind: string;
  extensionName: string;
  readOnlyToolPattern?: RegExp;
}

export function createWikiEditorExtension({
  stateKind,
  extensionName,
  readOnlyToolPattern = DEFAULT_READ_ONLY_WIKI_TOOL,
}: WikiEditorExtensionOptions) {
  const EditorState = defineDoc<EditorStateDoc>({
    kind: stateKind,
    version: 1,
    scope: "session",
    checkpointWhen: () => false,
    initial: (): EditorStateDoc => ({ passes: [], curatedAt: {} }),
  });

  return defineExtension({
    name: extensionName,
    sections: [
      section("wiki-editor-boundary", () =>
        [
          "Coordinator owns wiki_editor_history, mcp__wikiCuration__wiki_inventory_cluster, wiki_editor_checkpoint, and all shared wiki writes (wiki.save, wiki.edit, wiki.delete).",
          "Cloned worker conversations are strictly read-only on the wiki and cannot write articles or spawn nested clones.",
        ].join("\n"),
      ),
    ],
    hooks: [
      hook(ToolTask, {
        async beforeTool(call, api, ctx) {
          if (!(await isWorkerConversation(api, ctx))) return;
          if (WORKER_BLOCKED_TOOLS.has(call.name)) {
            return {
              block: `Cloned wiki-editor workers cannot call ${call.name}; return structured editing blueprints to the coordinator.`,
            };
          }
          if (call.name.startsWith("mcp__wiki__") && !readOnlyToolPattern.test(call.name)) {
            return {
              block: "Cloned wiki-editor workers have read-only wiki access; return edit/split blueprints to the coordinator.",
            };
          }
        },
      }),
    ],
    tools: [
      defineTool({
        name: "wiki_editor_history",
        replay: "safe",
        description:
          "Read durable wiki-editor curation timestamps and recent pass summaries from PostgreSQL session state so wiki_inventory_cluster respects cooldown windows.",
        parameters: { type: "object", additionalProperties: false, properties: {} },
        async execute(_args, api, ctx) {
          const snapshot = (await api.snapshot(EditorState, ctx)) as EditorStateDoc | null;
          return jsonOutput({
            curatedAt: { ...(snapshot?.curatedAt ?? {}) },
            recentPasses: (snapshot?.passes ?? []).slice(-10),
          });
        },
      }),
      defineTool({
        name: "wiki_editor_checkpoint",
        replay: "safe",
        description:
          "Record completed editing results for a cluster in durable PostgreSQL state so subsequent scheduled runs advance cleanly to the next cluster.",
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["articleIds", "summary"],
          properties: {
            articleIds: { type: "array", minItems: 1, items: { type: "string", minLength: 1 } },
            createdIds: { type: "array", items: { type: "string", minLength: 1 } },
            deletedIds: { type: "array", items: { type: "string", minLength: 1 } },
            charsBefore: { type: "integer", minimum: 0 },
            charsAfter: { type: "integer", minimum: 0 },
            summary: { type: "string", minLength: 1, maxLength: 1000 },
          },
        },
        async execute(args: Record<string, unknown>, api, ctx) {
          const now = api.now();
          const articleIds = Array.isArray(args.articleIds) ? args.articleIds.map(String) : [];
          const createdIds = Array.isArray(args.createdIds) ? args.createdIds.map(String) : [];
          const deletedIds = Array.isArray(args.deletedIds) ? args.deletedIds.map(String) : [];
          const pass: CurationPass = {
            at: now,
            articleIds,
            createdIds,
            deletedIds,
            charsBefore: typeof args.charsBefore === "number" ? args.charsBefore : null,
            charsAfter: typeof args.charsAfter === "number" ? args.charsAfter : null,
            summary: String(args.summary ?? ""),
          };
          await api.commit(async tx => {
            const state = (await tx.doc(EditorState)) as unknown as EditorStateDoc;
            for (const id of pass.articleIds) state.curatedAt[id] = now;
            for (const id of pass.createdIds) state.curatedAt[id] = now;
            state.passes.push(pass);
            if (state.passes.length > 100) state.passes.splice(0, state.passes.length - 100);
          }, ctx);
          return jsonOutput({ recorded: true, at: now, articleIds: pass.articleIds });
        },
      }),
    ],
  });
}

export interface WikiEditorScheduleOptions {
  id: string;
  cron: string;
  timezone?: string;
  missed?: "latest" | "skip";
  input?: string;
}

export interface WikiEditorAgentOptions {
  wikiName: string;
  wikiUrl: string;
  stateKind: string;
  extensionName: string;
  schedule: WikiEditorScheduleOptions;
  skillId?: string;
  clusterSize?: number;
  targetChars?: number;
  extraInstructions?: string;
}

export function buildWikiEditorInstructions({
  wikiName,
  wikiUrl,
  skillId = "company/edit-wiki",
  clusterSize = 4,
  targetChars = 25000,
  extraInstructions,
}: Pick<WikiEditorAgentOptions, "wikiName" | "wikiUrl" | "skillId" | "clusterSize" | "targetChars" | "extraInstructions">): string {
  const lines = [
    `You are the **${wikiName} Wiki Editor**, responsible for keeping \`${wikiUrl}\` concise, well-linked, and current.`,
    "",
    "## Workflow",
    `- Follow \`${skillId}\` with bounded cluster size \`${clusterSize}\` and target ceiling \`${targetChars}\` characters.`,
    "- Call `wiki_editor_history` first, then `mcp__wikiCuration__wiki_inventory_cluster` passing `curatedAt` timestamps.",
    "- Delegate read-only article analysis to cloned workers; commit verified trims and splits atomically in the coordinator.",
    "- Record completed cluster passes with `wiki_editor_checkpoint`, update `wiki-curation-log`, and report before/after sizes.",
  ];
  if (extraInstructions?.trim()) lines.push("", extraInstructions.trim());
  return lines.join("\n");
}

export function defineWikiEditorAgent(options: WikiEditorAgentOptions) {
  const {
    wikiName,
    stateKind,
    extensionName,
    schedule,
    skillId = "company/edit-wiki",
    clusterSize = 4,
    targetChars = 25000,
  } = options;

  const defaultInput =
    `Run the scheduled ${wikiName} wiki editing pass using ${skillId} with cluster size ${clusterSize} and target ceiling ${targetChars} characters. First call wiki_editor_history to read recently curated article timestamps, then call mcp__wikiCuration__wiki_inventory_cluster passing those curatedAt timestamps to select the next highest-priority oversized or stale cluster. Delegate read-only page analysis to cloned workers, commit verified trims/splits atomically in the coordinator, call wiki_editor_checkpoint, update wiki-curation-log, and summarize before/after sizes.`;

  const extension = createWikiEditorExtension({ stateKind, extensionName });

  return defineAgent({
    schedules: [
      {
        id: schedule.id,
        cron: schedule.cron,
        timezone: schedule.timezone ?? "America/New_York",
        instance: { mode: "new" },
        missed: schedule.missed ?? "latest",
        input: schedule.input ?? defaultInput,
      },
    ],
    skills: true,
    clones: true,
    baseInstructions: buildWikiEditorInstructions(options),
    extensions: [RequestCompletion, extension],
  });
}
