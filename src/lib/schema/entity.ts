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
 *   - Skill is also an Entity with hooks (onFormula, onCast), not a
 *     pure boilerplate shell. All kinds share the same Entity model.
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
  /** Entity-level metadata that drives hook boilerplate generation. */
  readonly meta?: EntityMeta;
  /** Semantic hook handlers with AST bodies. */
  readonly handlers: readonly EventHandler[];
}

/**
 * Entity-level traits — flat bag, data-driven form renders per kind.
 *
 * These values drive:
 *   - Hook boilerplate injection (isWeaponAttack, offhand, isAoe)
 *   - Skill/ico codegen from form fields (spriteTag, mainSpell, etc.)
 *   - Unlock condition generation (unlockAttrs, unlockLevel, etc.)
 *
 * Visibility per kind is controlled by TraitFieldDef in traits.ts.
 * New traits only require adding a field here + a TraitFieldDef entry.
 */
export interface EntityMeta {
  // ── Combat behavior (shell/aoe/impact/target) ──
  readonly isWeaponAttack?: boolean;
  readonly offhand?: boolean;
  readonly isAoe?: boolean;
  readonly weaponType?: string;

  // ── Skill init (skill kind only) ──
  readonly spriteTag?: string;
  readonly skillName?: string;
  readonly mainSpell?: string;
  readonly attributes?: string[];
  /** Passive skill CSV key (e.g. "care_blade"). Active skills use inline fields instead. */
  readonly skillAtr?: number | string;
  readonly filter?: string;
  readonly deleteOnLine?: boolean;
  readonly targetGroup?: string;
  readonly clickSnd?: string;

  // ── Skill attribute table (inlined from scr_skill_atr / skills_stat_csv) ──
  readonly targeting?: string;
  readonly range?: string;
  readonly cooldown?: number;
  readonly manaCost?: number;
  readonly duration?: number;
  readonly aoeLength?: number;
  readonly aoeWidth?: number;
  readonly isMovement?: boolean;
  readonly isMovingZone?: boolean;
  readonly bonusRange?: boolean;
  readonly skillClass?: string;
  readonly metacategory?: string;
  readonly branch?: string;
  readonly pattern?: string;
  readonly validators?: string;
  readonly isKnockback?: boolean;
  readonly isCrime?: boolean;
  readonly fumble?: number;
  readonly armorPiercing?: number;
  readonly categories?: string[];
  readonly tags?: string[];

  // ── Passive init ──
  readonly weapon?: string;
  readonly addTurn?: number;

  // ── Spell Create_0 (target/shell/birth kinds) ──
  readonly spellInitCalls?: string[];
  readonly spellAssigns?: { name: string; value: unknown }[];
  readonly spellAudioChoose?: unknown[];

  // ── Buff Create_0 (buff kind) ──
  readonly buffPreAtr?: { name: string; value: unknown }[];
  readonly buffPostAtr?: { name: string; value: unknown }[];

  // ── Unlock conditions (skill → ico fields, collapsed) ──
  readonly unlockAttrs?: string[];
  readonly unlockAttrValue?: number;
  readonly unlockLevel?: number;
  readonly unlockTier?: string;

  // ── Extensible: add new trait fields here ──
  readonly [key: string]: unknown;
}

// ═══════════════════════════════════════════════════════════════
// Skill tree — organizational structure for skill registration
// ═══════════════════════════════════════════════════════════════

/** Edge connector type between tree nodes. */
export type TreeEdgeKind = "and" | "or";

/** A node in the skill tree, referencing an entity by objectName. */
export interface TreeNode {
  /** Skill key from datamine (e.g. "Cleave", "care_blade"). */
  readonly skillKey: string;
  /** GML object name (e.g. "o_skill_Cleave_ico"). */
  readonly object: string;
  /** Grid position in the skill tree UI. */
  readonly x: number;
  readonly y: number;
}

/** A directed edge between two nodes in the tree. */
export interface TreeEdge {
  readonly from: number;
  readonly to: number;
  readonly kind: TreeEdgeKind;
}

/** A tier (unlock group) within a tree. */
export interface TierDef {
  /** Tier global variable name, e.g. "swords_tier1". */
  readonly name: string;
  /** Display name shown in the tier array, e.g. "Swords". */
  readonly displayName: string;
  /** Object names of skills in this tier. */
  readonly skills: readonly string[];
}

/** A complete skill tree definition. */
export interface SkillTree {
  /** Tree identifier, e.g. "sword", "pyromancy". */
  readonly id: string;
  /** Display text used in o_skill_category Create_0. */
  readonly displayText: string;
  /** Metacategory — determines tree tab grouping. */
  readonly metacategory: "weapon" | "utility" | "sorcery";
  /** Optional branch sprite asset ID. */
  readonly branchSprite?: number;
  readonly nodes: readonly TreeNode[];
  readonly edges: readonly TreeEdge[];
  readonly tiers: readonly TierDef[];
}

// ═══════════════════════════════════════════════════════════════
// Project file — flat entity list + tree registration
// ═══════════════════════════════════════════════════════════════

/**
 * Flat project structure.
 *
 * All entities are peers — `kind` differentiates behavior, hooks, and
 * codegen strategy. There is no SkillUnit grouping layer; reference
 * relationships (skill→aoe, impact→buff) are inferred at codegen time.
 *
 * Tree registration is a separate organizational concern — skillTrees
 * defines the visual layout + unlock tiers for the skill tree UI.
 */
export interface SkillForgeFile {
  readonly version: number;
  readonly entities: readonly Entity[];
  readonly skillTrees?: readonly SkillTree[];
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

const EntityMetaSchema = z.object({
  // combat
  isWeaponAttack: z.boolean().optional(),
  offhand: z.boolean().optional(),
  isAoe: z.boolean().optional(),
  weaponType: z.string().optional(),
  // skill init
  spriteTag: z.string().optional(),
  skillName: z.string().optional(),
  mainSpell: z.string().optional(),
  attributes: z.array(z.string()).optional(),
  skillAtr: z.union([z.number(), z.string()]).optional(),
  filter: z.string().optional(),
  deleteOnLine: z.boolean().optional(),
  targetGroup: z.string().optional(),
  clickSnd: z.string().optional(),
  // skill attribute table (inlined)
  targeting: z.string().optional(),
  range: z.string().optional(),
  cooldown: z.number().optional(),
  manaCost: z.number().optional(),
  duration: z.number().optional(),
  aoeLength: z.number().optional(),
  aoeWidth: z.number().optional(),
  isMovement: z.boolean().optional(),
  isMovingZone: z.boolean().optional(),
  bonusRange: z.boolean().optional(),
  skillClass: z.string().optional(),
  metacategory: z.string().optional(),
  branch: z.string().optional(),
  pattern: z.string().optional(),
  validators: z.string().optional(),
  isKnockback: z.boolean().optional(),
  isCrime: z.boolean().optional(),
  fumble: z.number().optional(),
  armorPiercing: z.number().optional(),
  categories: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  // passive init
  weapon: z.string().optional(),
  addTurn: z.number().optional(),
  // unlock (ico)
  unlockAttrs: z.array(z.string()).optional(),
  unlockAttrValue: z.number().optional(),
  unlockLevel: z.number().optional(),
  unlockTier: z.string().optional(),
}).passthrough();

const EntitySchema = z.object({
  kind: EntityKindSchema,
  objectName: z.string(),
  parent: z.string(),
  meta: EntityMetaSchema.optional(),
  handlers: z.array(EventHandlerSchema),
});

const TreeNodeSchema = z.object({
  skillKey: z.string(),
  object: z.string(),
  x: z.number(),
  y: z.number(),
});

const TreeEdgeSchema = z.object({
  from: z.number().int(),
  to: z.number().int(),
  kind: z.enum(["and", "or"]),
});

const TierDefSchema = z.object({
  name: z.string(),
  displayName: z.string(),
  skills: z.array(z.string()),
});

const SkillTreeSchema = z.object({
  id: z.string(),
  displayText: z.string(),
  metacategory: z.enum(["weapon", "utility", "sorcery"]),
  branchSprite: z.number().int().optional(),
  nodes: z.array(TreeNodeSchema),
  edges: z.array(TreeEdgeSchema),
  tiers: z.array(TierDefSchema),
});

/** Top-level project file schema. */
export const SkillForgeFileSchema = z.object({
  version: z.number().int(),
  entities: z.array(EntitySchema),
  skillTrees: z.array(SkillTreeSchema).optional(),
});
