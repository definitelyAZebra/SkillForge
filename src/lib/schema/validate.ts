/** Zod schemas for runtime validation of .skillforge files */

import { z } from "zod/v4";
import { CURRENT_VERSION } from "./skill";

// ── Expr AST ────────────────────────────────────────────────

const BinOp = z.enum(["+", "-", "*", "/", "==", "!=", "<", ">", "<=", ">=", "&&", "||"]);
const UnOp = z.enum(["-", "!"]);

export type ExprSchema = z.ZodType<
  | { t: "lit"; v: number | string | boolean }
  | { t: "ref"; path: string }
  | { t: "binop"; op: z.infer<typeof BinOp>; l: unknown; r: unknown }
  | { t: "unop"; op: z.infer<typeof UnOp>; e: unknown }
  | { t: "call"; fn: string; args: unknown[] }
  | { t: "cond"; test: unknown; then: unknown; else: unknown }
>;

const ExprSchema: z.ZodType<any> = z.union([
  z.object({ t: z.literal("lit"), v: z.union([z.number(), z.string(), z.boolean()]) }),
  z.object({ t: z.literal("ref"), path: z.string() }),
  z.object({ t: z.literal("binop"), op: BinOp, l: z.lazy(() => ExprSchema), r: z.lazy(() => ExprSchema) }),
  z.object({ t: z.literal("unop"), op: UnOp, e: z.lazy(() => ExprSchema) }),
  z.object({ t: z.literal("call"), fn: z.string(), args: z.array(z.lazy(() => ExprSchema)) }),
  z.object({ t: z.literal("cond"), test: z.lazy(() => ExprSchema), then: z.lazy(() => ExprSchema), else: z.lazy(() => ExprSchema) }),
]);

// ── Enums ───────────────────────────────────────────────────

const DamageType = z.enum([
  "Slashing", "Piercing", "Blunt", "Rending",
  "Fire", "Shock", "Frost", "Caustic",
  "Poison", "Arcane", "Psionic", "Unholy", "Sacred",
]);

const TargetType = z.enum([
  "No Target", "Target Object", "Target Point",
  "Target Area", "Target Ally",
]);

const AoePattern = z.enum([
  "normal", "circle", "pyramid", "line", "five", "pyramid_shift",
]);

const SkillClass = z.enum(["skill", "spell", "attack"]);
const MetaCategory = z.enum(["weapon", "utility", "sorcery", ""]);
const SkillParent = z.enum(["o_skill", "o_skill_pyromancy", "o_skill_geomancy", "o_skill_electromancy", "o_skill_arcanistics", "o_skill_swords"]);
const SpellParent = z.enum(["o_aoe_spell", "o_aoe_spell_animated", "o_aoe_spell_multiturn", "o_shell", "o_shell_damage"]);
const EffectTarget = z.enum(["target", "owner"]);
const BuffParent = z.enum([
  "o_buff", "o_physical_buff", "o_magical_buff", "o_mental_buff", "o_invisible_buff",
  "o_buff_stage", "o_buff_stance", "o_buff_maneuver", "o_buff_maneuver_stage",
  "o_debuff", "o_influence_debuff",
]);

const SkillBranch = z.enum([
  "none", "sword", "axe", "mace", "dagger",
  "spear", "staff", "shield", "ranged",
  "2hsword", "2haxe", "2hmace",
  "dual", "combat", "armor", "athletic",
  "pyromancy", "geomancy", "electromancy",
  "sanguimancy", "necromancy",
  "arcanistics", "magic_mastery",
]);

// ── Sub-schemas ─────────────────────────────────────────────

const CsvParams = z.object({
  target: TargetType,
  range: z.union([z.number(), z.literal("vis"), z.literal("range")]),
  cooldown: z.number().int().min(0),
  mpCost: z.number().int().min(0),
  isMovingZone: z.boolean(),
  duration: z.number().int().min(0),
  aoeLength: z.number().int().min(0),
  aoeWidth: z.number().int().min(0),
  isMovement: z.boolean(),
  pattern: AoePattern,
  class: SkillClass,
  canScaleRange: z.boolean(),
  startcast: z.string(),
  branch: SkillBranch,
  isKnockback: z.boolean(),
  isCrime: z.boolean(),
  metacategory: MetaCategory,
  fmb: z.number().int(),
  armorPiercing: z.union([z.number(), z.literal("x")]),
  isAttack: z.boolean(),
  isStance: z.boolean(),
  isCharge: z.boolean(),
  isManeuver: z.boolean(),
  isSpell: z.boolean(),
  tags: z.array(z.string()),
});

const UnlockConditions = z.object({
  tier: z.number().int().min(1),
  levelRequired: z.number().int().min(0),
  attributeRequirements: z.record(z.string(), z.number()),
  prerequisiteSkills: z.array(z.string()),
});

const StatFormula = z.object({
  stat: z.string(),
  expr: ExprSchema,
});

// ── Shared block schemas (single source of truth) ──────────

const z_weapon_attack = z.object({ kind: z.literal("weapon_attack"), weaponType: z.string(), hitAnimation: z.number().optional(), createImpact: z.boolean().optional() });
const z_magic_damage = z.object({ kind: z.literal("magic_damage"), damages: z.record(DamageType, ExprSchema.optional()) });
const z_apply_buff = z.object({ kind: z.literal("apply_buff"), buffRef: z.string(), duration: ExprSchema, target: EffectTarget.optional(), stage: ExprSchema.optional() });
const z_chance_effect = z.object({ kind: z.literal("chance_effect"), chance: ExprSchema, resistance: z.string().optional(), effect: z.string(), duration: ExprSchema, target: EffectTarget.optional() });
const z_knockback = z.object({ kind: z.literal("knockback"), distance: ExprSchema.optional(), reverse: z.boolean().optional() });
const z_bleed_check = z.object({ kind: z.literal("bleed_check"), chance: ExprSchema, minSeverity: z.number().int().optional(), maxSeverity: z.number().int().optional() });
const z_temp_stat_mod = z.object({ kind: z.literal("temp_stat_mod"), stat: z.string(), value: ExprSchema, duration: ExprSchema, target: EffectTarget.optional(), hidden: z.boolean().optional() });
const z_self_damage = z.object({ kind: z.literal("self_damage"), amount: ExprSchema });
const z_mp_drain = z.object({ kind: z.literal("mp_drain"), amount: ExprSchema, target: EffectTarget.optional() });
const z_custom = z.object({ kind: z.literal("custom"), gml: z.string(), writes: z.array(z.string()).optional(), reads: z.array(z.string()).optional() });

// ── EffectBlock (spell-compatible subset) ────────────────────

const EffectBlock = z.discriminatedUnion("kind", [
  z_weapon_attack, z_magic_damage, z_apply_buff, z_chance_effect,
  z_knockback, z_bleed_check, z_temp_stat_mod, z_self_damage, z_mp_drain, z_custom,
]);

// ── BehaviorBlock (full union including buff-specific kinds) ─

const BehaviorBlock = z.discriminatedUnion("kind", [
  z_weapon_attack, z_magic_damage, z_apply_buff, z_chance_effect,
  z_knockback, z_bleed_check, z_temp_stat_mod, z_self_damage, z_mp_drain,
  z.object({ kind: z.literal("stage_scaling_stat"), stat: z.string(), expr: ExprSchema }),
  z.object({ kind: z.literal("per_turn_heal"), amount: ExprSchema, target: EffectTarget.optional(), healType: z.enum(["hp", "mp"]).optional() }),
  z.object({ kind: z.literal("per_turn_body_heal"), amount: ExprSchema }),
  z.object({ kind: z.literal("init_stat"), stat: z.string(), value: ExprSchema }),
  z.object({ kind: z.literal("animation"), animId: z.number(), target: EffectTarget.optional() }),
  z_custom,
]);

const SpellConfig = z.object({
  parent: SpellParent,
  spriteName: z.string().optional(),
  birthSpriteName: z.string().optional(),
  category: z.string(),
  effects: z.array(EffectBlock),
  sound: z.number().optional(),
  castFrame: z.number().int().optional(),
  aoeAlarmDelay: z.number().int().optional(),
  destroyOnCastFrame: z.boolean().optional(),
  skillDuration: z.number().int().optional(),
  speed: z.number().optional(),
  canReflect: z.boolean().optional(),
});

const BuffData = z.object({
  buffParent: BuffParent,
  spriteName: z.string().optional(),
  maxDuration: z.number().int(),
  maxStage: z.number().int().min(1),
  stack: z.number().int().min(0).max(1),
  sound: z.number().int().optional(),
  weapon: z.string().optional(),
  useBuffAtr: z.boolean().optional(),
  haveDuration: z.boolean().optional(),
  canSave: z.boolean().optional(),
  extraCreateVars: z.record(z.string(), z.string()).optional(),
  clearDataMap: z.boolean().optional(),
  behaviors: z.array(BehaviorBlock),
  customEvents: z.record(z.string(), z.string()).optional(),
});

const SkillMeta = z.object({
  name: z.string().min(1),
  displayName: z.string().min(1),
  description: z.string(),
});

const ActiveSkill = z.object({
  type: z.literal("active"),
  skillParent: SkillParent,
  spriteName: z.string().optional(),
  csv: CsvParams,
  unlock: UnlockConditions,
  formulas: z.array(StatFormula),
  spell: SpellConfig,
});

const PassiveEvents = z.object({
  onCast: z.string().optional(),
  statRecalc: z.string().optional(),
  onKill: z.string().optional(),
  preAttack: z.string().optional(),
});

const PassiveSkill = z.object({
  type: z.literal("passive"),
  unlock: UnlockConditions,
  spriteName: z.string().optional(),
  weapon: z.string().optional(),
  formulas: z.array(StatFormula),
  events: PassiveEvents.optional(),
});

const SkillData = z.discriminatedUnion("type", [ActiveSkill, PassiveSkill]);

const SkillProject = z.object({
  meta: SkillMeta,
  skill: SkillData,
});

// ── File envelope ───────────────────────────────────────────

export const SkillFileSchema = z.object({
  $schema: z.literal("skillforge"),
  version: z.number().int().min(1),
  data: SkillProject,
});

const BuffProject = z.object({
  meta: SkillMeta,
  buff: BuffData,
});

export const BuffFileSchema = z.object({
  $schema: z.literal("skillforge-buff"),
  version: z.number().int().min(1),
  data: BuffProject,
});

// ── Skill Tree schemas ──────────────────────────────────────

const TreeParentCategory = z.enum(["weapon", "utility"]);

const SkillTreeNodeRef = z.discriminatedUnion("type", [
  z.object({ type: z.literal("project"), skillName: z.string().min(1) }),
  z.object({ type: z.literal("existing"), objectName: z.string().min(1) }),
]);

const SkillTreeNode = z.object({
  ref: SkillTreeNodeRef,
  varName: z.string().min(1),
});

const SkillTreeDep = z.object({
  from: z.number().int().min(0),
  to: z.number().int().min(0),
});

const SkillTreeData = z.object({
  parentCategory: TreeParentCategory,
  branchSprite: z.string().optional(),
  skillAchievement: z.string().optional(),
  nodes: z.array(SkillTreeNode),
  dependencies: z.array(SkillTreeDep),
});

const SkillTreeMeta = z.object({
  name: z.string().min(1),
  displayName: z.string().min(1),
});

const SkillTreeProject = z.object({
  meta: SkillTreeMeta,
  tree: SkillTreeData,
});

export const SkillTreeFileSchema = z.object({
  $schema: z.literal("skillforge-tree"),
  version: z.number().int().min(1),
  data: SkillTreeProject,
});

// ── Validation helpers ──────────────────────────────────────

export function parseSkillFile(json: unknown) {
  return SkillFileSchema.safeParse(json);
}

export function parseBuffFile(json: unknown) {
  return BuffFileSchema.safeParse(json);
}

export function parseSkillTreeFile(json: unknown) {
  return SkillTreeFileSchema.safeParse(json);
}

// ── Project file schema ─────────────────────────────────────

const ProjectMeta = z.object({
  name: z.string().min(1),
  displayName: z.string().min(1),
  description: z.string(),
});

const ProjectData = z.object({
  meta: ProjectMeta,
  skills: z.array(SkillProject),
  buffs: z.array(BuffProject),
  trees: z.array(SkillTreeProject),
});

export const ProjectFileSchema = z.object({
  $schema: z.literal("skillforge-project"),
  version: z.number().int().min(1),
  data: ProjectData,
});

export function parseProjectFile(json: unknown) {
  return ProjectFileSchema.safeParse(json);
}

export function isCurrentVersion(file: { version: number }): boolean {
  return file.version === CURRENT_VERSION;
}
