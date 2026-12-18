import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const BUNDLED_ROLE_SKILLS = [
  "edit-wiki",
  "narrated-demo",
  "aws-architecture-diagram",
] as const;

export type BundledRoleSkillName = (typeof BUNDLED_ROLE_SKILLS)[number];

/** Absolute path to the bundled skills directory inside @dispatch/roles. */
export const roleSkillsDir = resolve(pkgRoot, "skills");

/** Resolve the SKILL.md path for a bundled role skill. */
export function getRoleSkillPath(name: BundledRoleSkillName): string {
  return resolve(roleSkillsDir, name, "SKILL.md");
}

/** Read a bundled role skill's Markdown contents synchronously. */
export function readRoleSkill(name: BundledRoleSkillName): string {
  return readFileSync(getRoleSkillPath(name), "utf8");
}
