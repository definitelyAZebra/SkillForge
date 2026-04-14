/**
 * Entity & hook type definitions for Stoneshard skill objects.
 *
 * Design principles (2026-04-14):
 *   - Modders see **semantic hook names** ("onHit", "onDamageTaken"),
 *     never raw GML event numbers.
 *   - Hook availability per entity kind is defined in a separate
 *     **hook registry** (hooks.ts), not hardcoded here.
 *   - Composition (invisible_buff, shadow subclass) is transparent —
 *     codegen auto-generates proxies; the schema stays clean.
 *   - Skill is a declarative orchestrator (zero canvas) with
 *     auto-generated formula + boilerplate.
 */

import { z } from "zod/v4";
import type { GmlStmt } from "../codegen/gml-ast";

// ═══════════════════════════════════════════════════════════════
// Entity kinds — 9-way split by behavior model
// ═══════════════════════════════════════════════════════════════

/**
 * Entity kinds, split by GML base class + behavior model.
 *
 * Spell is NOT unified — 5 subtypes have completely different
 * dispatch mechanisms (event numbers, trigger sources, lifecycles).
 */
export const EntityKind = {
  // ── spell subtypes (5) ──
  Shell: "shell",       // o_shell_damage: projectile flight + collision
  Aoe: "aoe",           // o_aoe_spell/animated/multiturn: zone dispatch
  Impact: "impact",     // o_spellimpact_damage: grid-based landing
  Target: "target",     // o_target_spell: Alarm-driven melee/ranged
  Birth: "birth",       // o_spellbirth: cast animation + spawn

  // ── independent entity types ──
  Tile: "tile",         // o_mark_spell_damage: persistent ground effect
  Buff: "buff",         // c_abstract_states subtree: buff/debuff/state
  Passive: "passive",   // o_skill_passive: passive skill hooks

  // ── orchestrator (auto-generated, no canvas) ──
  Skill: "skill",       // o_skill + o_skill_ico: boilerplate shell
} as const;

export type EntityKindValue = (typeof EntityKind)[keyof typeof EntityKind];

// ═══════════════════════════════════════════════════════════════
// Event handler — keyed by semantic hook name
// ═══════════════════════════════════════════════════════════════

/**
 * A single event handler.
 *
 * `hook` is a semantic name (e.g. "onHit", "onTick", "onDamageTaken").
 * The mapping from hook → GML event is in the hook registry (hooks.ts),
 * NOT here. This keeps the schema stable across audit updates.
 */
export interface EventHandler {
  /** Semantic hook name — must exist in the hook registry for this kind. */
  readonly hook: string;
  /** AST body for the handler's custom logic. */
  readonly body: readonly GmlStmt[];
}

// ═══════════════════════════════════════════════════════════════
// Entity — a single GML object
// ═══════════════════════════════════════════════════════════════

/** A single GML object with its event handlers. */
export interface Entity {
  readonly kind: EntityKindValue;
  /** GML object name, e.g. "o_whirlwind" or "o_b_steel_feast". */
  readonly objectName: string;
  /** Parent object name, e.g. "o_aoe_spell_animated" or "o_buff". */
  readonly parent: string;
  /** Semantic hook handlers with AST bodies. */
  readonly handlers: readonly EventHandler[];
}

// ═══════════════════════════════════════════════════════════════
// SkillUnit — the group of entities that make up one skill
// ═══════════════════════════════════════════════════════════════

/**
 * A complete skill unit — the group of entities that make up one skill.
 *
 * The `skill` kind entity (o_skill + o_skill_ico) is auto-generated
 * from config fields + formula. It's an orchestrator, not a canvas.
 *
 * E.g. Whirlwind = skill(auto) + birth + aoe + buff
 */
export interface SkillUnit {
  /** Human-readable skill name, e.g. "Whirlwind". */
  readonly name: string;
  /** Skill-level config that drives boilerplate generation. */
  readonly config: SkillConfig;
  /** All behavior entities belonging to this skill. */
  readonly entities: readonly Entity[];
}

/**
 * Declarative config for the skill orchestrator layer.
 * Drives auto-generation of o_skill + o_skill_ico + birth boilerplate.
 */
export interface SkillConfig {
  /** Weapon type constraint, e.g. "sword", "2hsword". */
  readonly weaponType?: string;
  /** Skill class: "skill" | "spell" | "attack". */
  readonly skillClass: string;
  /** Target mode from CSV: "No Target" | "Target Object" | "Target Point" | "Target Area" | "Target Ally". */
  readonly targetMode: string;
  /** Skill tree branch, e.g. "sword", "pyromancy". */
  readonly branch: string;
  /** AoE pattern if applicable: "normal" | "circle" | "pyramid" | "line" | "five" | "pyramid_shift". */
  readonly pattern?: string;
  /**
   * Formula entries for Other_17 auto-generation.
   * ~95% of skills use pure attribute scaling.
   */
  readonly formulas?: readonly FormulaEntry[];
}

/** A single stat formula entry for Other_17 auto-generation. */
export interface FormulaEntry {
  /** Stat key, e.g. "Slashing_Damage", "base_range". */
  readonly stat: string;
  /** Base value at skill level 0. */
  readonly base: number;
  /** Attribute scaling coefficients. */
  readonly scaling?: readonly { readonly attr: string; readonly coeff: number }[];
  /** Magic school for school-power scaling. */
  readonly school?: string;
}

// ═══════════════════════════════════════════════════════════════
// Project file
// ═══════════════════════════════════════════════════════════════

export interface SkillForgeFile {
  readonly version: number;
  readonly units: readonly SkillUnit[];
}

// ═══════════════════════════════════════════════════════════════
// Zod schemas (serialization / validation)
// ═══════════════════════════════════════════════════════════════

const GmlStmtSchema = z.unknown();

const EventHandlerSchema = z.object({
  hook: z.string(),
  body: z.array(GmlStmtSchema),
});

const EntityKindSchema = z.enum(
  Object.values(EntityKind) as [string, ...string[]]
);

const EntitySchema = z.object({
  kind: EntityKindSchema,
  objectName: z.string(),
  parent: z.string(),
  handlers: z.array(EventHandlerSchema),
});

const FormulaEntrySchema = z.object({
  stat: z.string(),
  base: z.number(),
  scaling: z.array(z.object({ attr: z.string(), coeff: z.number() })).optional(),
  school: z.string().optional(),
});

const SkillConfigSchema = z.object({
  weaponType: z.string().optional(),
  skillClass: z.string(),
  targetMode: z.string(),
  branch: z.string(),
  pattern: z.string().optional(),
  formulas: z.array(FormulaEntrySchema).optional(),
});

const SkillUnitSchema = z.object({
  name: z.string(),
  config: SkillConfigSchema,
  entities: z.array(EntitySchema),
});

/** Top-level project file schema. */
export const SkillForgeFileSchema = z.object({
  version: z.number().int(),
  units: z.array(SkillUnitSchema),
});
