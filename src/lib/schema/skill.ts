/** SkillForge data model — matches architecture in skillforge-arch.md */

import type { Expr } from "./expr";

// ── Damage types (13 from scr_damage_init) ──────────────────

export type DamageType =
  | "Slashing" | "Piercing" | "Blunt" | "Rending"
  | "Fire" | "Shock" | "Frost" | "Caustic"
  | "Poison" | "Arcane" | "Psionic" | "Unholy" | "Sacred";

// ── CSV 29-column params (pure form) ────────────────────────

export type TargetType =
  | "No Target" | "Target Object" | "Target Point"
  | "Target Area" | "Target Ally";

export type AoePattern =
  | "normal" | "circle" | "pyramid" | "line"
  | "five" | "pyramid_shift";

export type SkillClass = "skill" | "spell" | "attack";

export type MetaCategory = "weapon" | "utility" | "sorcery" | "";

export type SkillBranch =
  | "none" | "sword" | "axe" | "mace" | "dagger"
  | "spear" | "staff" | "shield" | "ranged"
  | "2hsword" | "2haxe" | "2hmace"
  | "dual" | "combat" | "armor" | "athletic"
  | "pyromancy" | "geomancy" | "electromancy"
  | "sanguimancy" | "necromancy"
  | "arcanistics" | "magic_mastery";

export interface CsvParams {
  target: TargetType;
  range: number | "vis" | "range";
  cooldown: number;
  mpCost: number;
  isMovingZone: boolean;
  duration: number;
  aoeLength: number;
  aoeWidth: number;
  isMovement: boolean;
  pattern: AoePattern;
  class: SkillClass;
  canScaleRange: boolean;
  startcast: string;
  branch: SkillBranch;
  isKnockback: boolean;
  isCrime: boolean;
  metacategory: MetaCategory;
  fmb: number;
  armorPiercing: number | "x" | 0;
  isAttack: boolean;
  isStance: boolean;
  isCharge: boolean;
  isManeuver: boolean;
  isSpell: boolean;
  tags: string[];
}

// ── Unlock conditions (ico Create_0) ────────────────────────

export interface UnlockConditions {
  tier: number;
  levelRequired: number;
  attributeRequirements: Record<string, number>;
  prerequisiteSkills: string[];
}

// ── StatFormula (Other_17) ──────────────────────────────────

export interface StatFormula {
  stat: string;
  expr: Expr;
}

// ── Skill parent (determines inherited behavior) ────────────

export type SkillParent =
  | "o_skill"               // generic skill (234 children)
  | "o_skill_pyromancy"     // +Miscast_Type + passive trigger + range bonus
  | "o_skill_geomancy"
  | "o_skill_electromancy"
  | "o_skill_arcanistics"
  | "o_skill_swords";       // pure classification, no extra events

// ── Spell parent (determines spell behavior) ────────────────

export type SpellParent =
  | "o_aoe_spell"             // simple AoE (auto-destroy 5 frames, scr_damage_init)
  | "o_aoe_spell_animated"    // animated AoE (castFrame required, no auto-destroy)
  | "o_aoe_spell_multiturn"   // multi-turn AoE (skillDuration required)
  | "o_shell"                 // projectile base (no built-in damage)
  | "o_shell_damage";         // projectile + damage (most common projectile)

export interface SpellConfig {
  parent: SpellParent;
  spriteName?: string;
  birthSpriteName?: string;
  category: string;
  effects: EffectBlock[];
  sound?: number;
  // AoE animated
  castFrame?: number;
  aoeAlarmDelay?: number;
  destroyOnCastFrame?: boolean;
  // Multiturn
  skillDuration?: number;
  // Projectile
  speed?: number;
  canReflect?: boolean;
}

export type EffectTarget = "target" | "owner";

// ── BehaviorBlock (unified semantic unit with multi-event projection) ──

/**
 * A semantic behavior unit. Each kind knows how to project
 * GML fragments into one or more event slots.
 *
 * Spell-compatible kinds form the EffectBlock subset (spell Other_10).
 * Buff-specific kinds project to Create_0 + Other_14 + Other_15 etc.
 */
export type BehaviorBlock =
  // ── Spell hit effects (project to: spell Other_10) ──────────
  | { kind: "weapon_attack"; weaponType: string; hitAnimation?: number; createImpact?: boolean }
  | { kind: "magic_damage"; damages: Partial<Record<DamageType, Expr>> }

  // ── Shared effects (usable in spell, buff per-turn, passive hooks) ──
  | { kind: "apply_buff"; buffRef: string; duration: Expr; target?: EffectTarget; stage?: Expr }
  | { kind: "chance_effect"; chance: Expr; resistance?: string; effect: string; duration: Expr; target?: EffectTarget }
  | { kind: "knockback"; distance?: Expr; reverse?: boolean }
  | { kind: "bleed_check"; chance: Expr; minSeverity?: number; maxSeverity?: number }
  | { kind: "temp_stat_mod"; stat: string; value: Expr; duration: Expr; target?: EffectTarget; hidden?: boolean }
  | { kind: "self_damage"; amount: Expr }
  | { kind: "mp_drain"; amount: Expr; target?: EffectTarget }

  // ── Buff-specific (project to: Create_0 + Other_14 + Other_15) ──
  | { kind: "stage_scaling_stat"; stat: string; expr: Expr }
  | { kind: "per_turn_heal"; amount: Expr; target?: EffectTarget; healType?: "hp" | "mp" }
  | { kind: "per_turn_body_heal"; amount: Expr }
  | { kind: "init_stat"; stat: string; value: Expr }
  // counter_trigger deferred to Phase 2 (recursive UI complexity)
  | { kind: "animation"; animId: number; target?: EffectTarget }

  // ── Escape hatch ────────────────────────────────────────────
  | { kind: "custom"; gml: string; writes?: string[]; reads?: string[] };

// ── EffectBlock (spell-compatible subset of BehaviorBlock) ───

/** Kinds valid in SpellConfig.effects */
export type SpellEffectKind =
  | "weapon_attack" | "magic_damage"
  | "apply_buff" | "chance_effect" | "knockback" | "bleed_check"
  | "temp_stat_mod" | "self_damage" | "mp_drain" | "custom";

/** Narrowed BehaviorBlock for spell context — excludes buff-specific kinds. */
export type EffectBlock = Extract<BehaviorBlock, { kind: SpellEffectKind }>;

// ── Buff (independent entity) ───────────────────────────────

/** Buff parent class — value IS the GML class name */
export type BuffParent =
  | "o_buff"                  // generic positive buff (buff_snd=1228)
  | "o_physical_buff"         // physical (auto name lookup + "Physical" type + speech)
  | "o_magical_buff"          // magical ("Magical" type + passive skill trigger)
  | "o_mental_buff"           // mental ("Mental" type + speech)
  | "o_invisible_buff"        // hidden (no UI icon, stage starts at 0)
  | "o_buff_stage"            // staged (auto merge + event_user(5) hook)
  | "o_buff_stance"           // stance (staged + mutual exclusion + weapon check + attack stage decay)
  | "o_buff_maneuver"         // maneuver (type label)
  | "o_buff_maneuver_stage"   // maneuver staged (per-owner merge)
  | "o_debuff"                // generic negative debuff (buff_snd=1193)
  | "o_influence_debuff";     // influence debuff ("Influence" type)

export interface BuffData {
  buffParent: BuffParent;
  spriteName?: string;           // buff icon sprite (invisible_buff usually none)
  maxDuration: number;           // max_duration (-1 = permanent)
  maxStage: number;              // max_stage (1 = no staging)
  stack: number;                 // 0 or 1
  sound?: number;                // buff_snd asset ID
  weapon?: string;               // weapon type restriction (stance only)
  useBuffAtr?: boolean;            // emit scr_buff_atr() in Create_0 (default true; false for meta-buffs)
  haveDuration?: boolean;          // emit have_duration = false in Create_0 (default undefined = inherit)
  canSave?: boolean;               // emit can_save = false in Create_0 (default undefined = inherit)
  extraCreateVars?: Record<string, string>;  // arbitrary Create_0 variable assignments (e.g. atr: "-4")
  clearDataMap?: boolean;          // true = ds_map_clear + ds_map_add (staged buffs), false = ds_map_replace (default)
  behaviors: BehaviorBlock[];    // v2: replaces statModifiers + perTurnEffects
  customEvents?: Record<string, string>;  // event name → raw GML
}

export interface BuffProject {
  meta: SkillMeta;
  buff: BuffData;
}

export interface BuffFile {
  $schema: "skillforge-buff";
  version: number;
  data: BuffProject;
}

// ── Skill project (top-level) ───────────────────────────────

export interface SkillMeta {
  name: string;
  displayName: string;
  description: string;
}

export interface ActiveSkill {
  type: "active";
  skillParent: SkillParent;
  spriteName?: string;
  csv: CsvParams;
  unlock: UnlockConditions;
  formulas: StatFormula[];
  spell: SpellConfig;
}

/** Custom GML event hooks for passive skills */
export interface PassiveEvents {
  onCast?: string;       // Other_13 — cast-time logic
  statRecalc?: string;   // Other_17 — full override (replaces formulas-based generation)
  onKill?: string;       // Other_19 — on-kill trigger
  preAttack?: string;    // Other_20 — pre-attack stat modification
}

export interface PassiveSkill {
  type: "passive";
  unlock: UnlockConditions;
  spriteName?: string;
  weapon?: string;                    // weapon type restriction (e.g. "sword")
  formulas: StatFormula[];            // Other_17 simple stat bonuses (ds_map_replace)
  events?: PassiveEvents;
}

export type SkillData = ActiveSkill | PassiveSkill;

export interface SkillProject {
  meta: SkillMeta;
  skill: SkillData;
}

// ── File envelope ───────────────────────────────────────────

export const CURRENT_VERSION = 1;

export interface SkillFile {
  $schema: "skillforge";
  version: number;
  data: SkillProject;
}

// ── Skill Tree (independent .skilltree entity) ──────────────

export type TreeParentCategory = "weapon" | "utility";

/** Reference to a skill: project-internal or existing game object */
export type SkillTreeNodeRef =
  | { type: "project"; skillName: string }
  | { type: "existing"; objectName: string };

/** A node in the skill tree */
export interface SkillTreeNode {
  ref: SkillTreeNodeRef;
  /** Variable name for ctr_SkillPoint in Other_24, e.g. "_cleave" */
  varName: string;
}

/** Dependency edge: `from` must be learned before `to` (visual connection) */
export interface SkillTreeDep {
  from: number;  // index into nodes[]
  to: number;    // index into nodes[]
}

export interface SkillTreeData {
  parentCategory: TreeParentCategory;
  branchSprite?: string;
  skillAchievement?: string;
  nodes: SkillTreeNode[];
  dependencies: SkillTreeDep[];
}

export interface SkillTreeProject {
  meta: {
    name: string;
    displayName: string;
  };
  tree: SkillTreeData;
}

export interface SkillTreeFile {
  $schema: "skillforge-tree";
  version: number;
  data: SkillTreeProject;
}

// ── Project file (aggregates skills + buffs + trees) ────────

export interface ProjectMeta {
  name: string;
  displayName: string;
  description: string;
}

export interface ProjectData {
  meta: ProjectMeta;
  skills: SkillProject[];
  buffs: BuffProject[];
  trees: SkillTreeProject[];
}

export interface ProjectFile {
  $schema: "skillforge-project";
  version: number;
  data: ProjectData;
}
