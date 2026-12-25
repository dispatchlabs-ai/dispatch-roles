export {
  buildNeoInstructions,
  defineNeoAgent,
  neoSlackManifest,
  type NeoAgentOptions,
  type NeoAwsInspectorConfig,
  type NeoScheduleOptions,
} from "./neo.js";

export {
  buildWikiEditorInstructions,
  createWikiEditorExtension,
  defineWikiEditorAgent,
  type WikiEditorAgentOptions,
  type WikiEditorExtensionOptions,
  type WikiEditorScheduleOptions,
} from "./wiki-editor.js";

export {
  buildVideoCreatorInstructions,
  buildVideoReviewerInstructions,
  defineVideoCreatorAgent,
  defineVideoReviewerAgent,
  type VideoCreatorAgentOptions,
  type VideoReviewerAgentOptions,
} from "./video-creator.js";

export {
  BUNDLED_ROLE_SKILLS,
  getRoleSkillPath,
  readRoleSkill,
  roleSkillsDir,
  type BundledRoleSkillName,
} from "./skills.js";

export {
  defineBugReproducerAgent,
  defineCodeReviewerAgent,
  defineCoderAgent,
  defineDeployerAgent,
  defineDesktopBuilderAgent,
  defineMergerAgent,
  definePrMakerAgent,
  defineTestLeadAgent,
  type CodingRoleOptions,
  type DeployTarget,
  type DeployerOptions,
  type MergerOptions,
  type ShipApproval,
  type TestLeadOptions,
} from "./coding-team.js";
