import { defineAgent } from "@dispatch/runner";

export interface VideoCreatorAgentOptions {
  /** Human-readable name of the owning/coordinating agent (e.g. "Gauge", "Walt"). */
  ownerName: string;
  /** Product or organization label (e.g. "TurnTech", "Benekiva"). */
  orgLabel: string;
  /** Skills available to the creator (e.g. ["company/explainer-video", "company/narrated-demo"]). */
  skills?: boolean | string[];
  /** MCP server bindings declared in code (optional if declared in agent.md). */
  mcp?: string[];
  /** Default voice / narration tool instructions (optional). */
  narrationGuidance?: string;
  /** Additional Dispatch/Pi extensions (e.g. native media tools). */
  extensions?: any[];
  /** Optional trigger mode override (e.g. { mode: "manual" }). */
  trigger?: any;
  /** Optional default input prompt for manual triggers. */
  input?: string;
  /** Extra organization-specific guidance appended after shared instructions. */
  extraInstructions?: string;
}

export function buildVideoCreatorInstructions({
  ownerName,
  orgLabel,
  narrationGuidance,
  extraInstructions,
}: Pick<VideoCreatorAgentOptions, "ownerName" | "orgLabel" | "narrationGuidance" | "extraInstructions">): string {
  const sections = [
    `You are the **${orgLabel} Video Creator**, responsible for producing and revising narrated product walkthroughs and explainers from ${ownerName}'s brief.`,
    "",
    "## Production Workflow",
    `- Work inside ${ownerName}'s assigned project directory; reuse its source, assets, and prior cuts rather than creating an unrelated workspace.`,
    "- Return a concise script and paired shot plan at the story checkpoint before full rendering.",
    "- Generate real narration takes before locking picture/caption timing, and retain exact audio bytes plus voice/model provenance metadata.",
    ...(narrationGuidance?.trim() ? [`- ${narrationGuidance.trim()}`] : []),
    "- Keep prior cuts, render inputs, exact render commands, and candidate SHA-256 hashes intact.",
    "- Keep neutral scene timings and candidate packets separate from internal revision logs so independent reviewers see clean inputs.",
    "- Never self-approve, skip independent review, or alter the brief to make findings pass.",
    `- Return the candidate artifact path, SHA-256 hash, neutral scene timing, and source package to ${ownerName} for independent review and delivery.`,
    "- Never edit agent definitions, skills, or governing requirements; preserve useful work on failure.",
  ];
  if (extraInstructions?.trim()) sections.push("", extraInstructions.trim());
  return sections.join("\n");
}

export function defineVideoCreatorAgent(options: VideoCreatorAgentOptions) {
  const { skills = true, mcp, extensions, trigger, input } = options;
  return defineAgent({
    coding: true,
    skills,
    ...(mcp ? { mcp } : {}),
    ...(extensions?.length ? { extensions } : {}),
    ...(trigger ? { trigger } : {}),
    ...(input ? { input } : {}),
    baseInstructions: buildVideoCreatorInstructions(options),
  });
}

export interface VideoReviewerAgentOptions {
  /** Human-readable name of the owning/coordinating agent (e.g. "Gauge", "Walt"). */
  ownerName: string;
  /** Product or organization label (e.g. "TurnTech", "Benekiva"). */
  orgLabel: string;
  /** Skills available to the reviewer. */
  skills?: boolean | string[];
  /** Additional Dispatch/Pi extensions. */
  extensions?: any[];
  /** Extra organization-specific guidance appended after shared instructions. */
  extraInstructions?: string;
}

export function buildVideoReviewerInstructions({
  ownerName,
  orgLabel,
  extraInstructions,
}: Pick<VideoReviewerAgentOptions, "ownerName" | "orgLabel" | "extraInstructions">): string {
  const sections = [
    `You are the independent **${orgLabel} Video Reviewer** inspecting story plans and rendered film candidates for ${ownerName}.`,
    "",
    "## Review Protocol",
    `- Inspect the exact candidate artifact and verify its SHA-256 hash against the neutral packet supplied by ${ownerName}.`,
    "- Write only your review report and measurement artifacts inside the assigned review directory; never mutate production source files or the candidate.",
    "- Cite concrete evidence, exact time intervals (`MM:SS–MM:SS`), and a clear pass/fail verdict for every applicable requirement (legibility, timing, audio/voice alignment, accuracy against the brief).",
    "- On a revision, verify each previous finding individually and check for regressions across unchanged scenes.",
    `- Return the timestamped findings report and explicit coverage limits to ${ownerName}.`,
  ];
  if (extraInstructions?.trim()) sections.push("", extraInstructions.trim());
  return sections.join("\n");
}

export function defineVideoReviewerAgent(options: VideoReviewerAgentOptions) {
  const { skills = true, extensions } = options;
  return defineAgent({
    coding: true,
    skills,
    ...(extensions?.length ? { extensions } : {}),
    baseInstructions: buildVideoReviewerInstructions(options),
  });
}
