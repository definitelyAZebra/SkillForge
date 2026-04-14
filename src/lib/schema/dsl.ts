/**
 * Domain DSL — Stoneshard combat entity behavior language
 *
 * Design: typed AST for a trigger-editor style UI.
 * Each EventHandler = event slot + Block[].
 * Blocks are either actions (leaf verbs) or control flow (if/foreach).
 *
 * Validated against real datamine entities — see dsl.test.ts
 */

import type { Expr } from "./expr";

// ── State variables ──────────────────────────────────────────

/** Typed state variable on the entity (codegen → Create_0 instance vars) */
export type StateVar =
  | { type: "counter"; name: string; initial: number }
  | { type: "flag"; name: string; initial: boolean }
  | { type: "ref"; name: string };

// ── Target references ───────────────────────────────────────

/** Who is affected by an action */
export type TargetRef = "owner" | "target" | "self" | "point";

// ── Actions (verbs) ─────────────────────────────────────────

export type Action =
  | { verb: "stat.temp"; key: string; value: Expr; duration: Expr; stacks?: Expr; target?: TargetRef }
  | { verb: "stat.formula"; key: string; value: Expr }
  | { verb: "stat.boost"; key: string; value: Expr; target?: TargetRef }
  | { verb: "stat.debuff"; key: string; value: Expr; duration: Expr; source?: TargetRef; target?: TargetRef; stacks?: Expr }
  | { verb: "effect.apply"; ref: string; duration: Expr; target?: TargetRef; stacks?: Expr; overwrite?: boolean }
  | { verb: "effect.modify"; ref: string; field: "duration" | "stacks"; value: Expr; target?: TargetRef }
  | { verb: "effect.update"; ref: string; target?: TargetRef; duration?: Expr; maxStacks?: Expr }
  | { verb: "effect.remove"; ref: string; target?: TargetRef }
  | { verb: "effect.extend"; turns: Expr }
  | { verb: "heal.hp"; amount: Expr; target?: TargetRef }
  | { verb: "heal.mp"; amount: Expr; target?: TargetRef }
  | { verb: "drain.mp"; amount: Expr; target?: TargetRef }
  | { verb: "damage.init" }
  | { verb: "damage.calc"; damageType?: string; amount: Expr; target?: TargetRef }
  | { verb: "damage.multiply"; damageType: string; factor: Expr }
  | { verb: "damage.deal"; target?: TargetRef; showLog?: boolean; isAOE?: boolean }
  | { verb: "damage.bodypart"; parts: string[] }
  | { verb: "damage.pure"; source: TargetRef; target: TargetRef; amount: Expr; showLog?: boolean }
  | { verb: "cooldown.category"; skill: string; turns: Expr; skillTreeId?: number }
  | { verb: "cooldown.reset"; skill: string }
  | { verb: "cooldown.tick"; turns: Expr }
  | { verb: "cooldown.reduceAll"; turns?: Expr }
  | { verb: "knockback"; source?: TargetRef; target?: TargetRef; distance?: Expr; reverse?: boolean }
  | { verb: "weapon.attack"; type?: string }
  | { verb: "impact.create"; target?: TargetRef }
  | { verb: "passive.dispatch"; ref: string; caller?: TargetRef; target?: TargetRef; isCrit?: boolean; attackResult?: string; damage?: Expr }
  | { verb: "buff.invoke"; ref: string; target?: TargetRef }
  | { verb: "effect.consume"; ref: string; target?: TargetRef; saveTo: string }
  | { verb: "effect.chance"; ref: string; chance: Expr; duration: Expr; target?: TargetRef; source?: TargetRef }
  | { verb: "block.restore" }
  | { verb: "cooldown.randomReduce"; skills: string[] }
  | { verb: "tile.create"; ref: string; props?: Record<string, Expr>; durationScale?: boolean }
  | { verb: "tile.fire"; target?: TargetRef }
  | { verb: "turn.advance"; countRef?: string }
  | { verb: "psy.change"; amount: Expr }
  | { verb: "self.destroy" }
  | { verb: "state.set"; name: string; value: Expr }
  | { verb: "state.increment"; name: string; max?: Expr }
  | { verb: "state.decrement"; name: string; min?: number }
  | { verb: "animation"; sprite: string }
  | { verb: "sound"; asset: string; scope?: TargetRef }
  | { verb: "target.fromTile" }
  | { verb: "log"; name: Expr }
  | { verb: "spell.trigger"; event: number }
  | { verb: "dispatch.handler"; ref: string; event: number; passTarget?: boolean }
  | { verb: "raw_gml"; code: string };

// ── Conditions (predicates) ─────────────────────────────────

export type Condition =
  | { pred: "weapon.is"; type: WeaponType }
  | { pred: "weapon.isRanged" }
  | { pred: "weapon.isTwoHanded" }
  | { pred: "attack.result"; op: CompareOp; value: string }
  | { pred: "target.state"; op: CompareOp; value: string }
  | { pred: "target.is"; check: "unit" | "enemy" | "player" }
  | { pred: "nearby.enemyCount"; op: CompareOp; value: Expr }
  | { pred: "distance.to"; target: TargetRef; op: CompareOp; value: Expr }
  | { pred: "hp.percent"; target?: TargetRef; op: CompareOp; value: Expr }
  | { pred: "stat.compare"; key: string; target?: TargetRef; op: CompareOp; value: Expr }
  | { pred: "chance"; percent: Expr }
  | { pred: "has.buff"; ref: string; target?: TargetRef }
  | { pred: "same.target" }
  | { pred: "state.check"; name: string; op: CompareOp; value: Expr }
  | { pred: "shield.weight"; op: CompareOp; value: string }
  | { pred: "water.filter"; target?: TargetRef }
  | { pred: "expr"; expr: Expr }
  | { pred: "and"; conditions: Condition[] }
  | { pred: "or"; conditions: Condition[] }
  | { pred: "not"; condition: Condition };

export type CompareOp = "==" | "!=" | "<" | ">" | "<=" | ">=";

export type WeaponType =
  | "sword" | "mace" | "axe" | "dagger" | "spear" | "shield"
  | "2hsword" | "2hmace" | "2haxe" | "2hStaff"
  | "bow" | "crossbow";

// ── Blocks (control flow + actions) ─────────────────────────

export type Block =
  | { type: "action"; action: Action }
  | { type: "if"; condition: Condition; then: Block[]; else?: Block[] }
  | { type: "foreach_nearby"; range: Expr; filter?: Condition; body: Block[] }
  | { type: "foreach_enemy"; range: Expr; body: Block[] }
  | { type: "repeat"; count: Expr; body: Block[] }
  | { type: "damage.resolve" }
  | { type: "guard.aoeZone"; body: Block[] }
  | { type: "charge.onTile"; config: ChargeConfig }
  | { type: "foreach_object"; ref: string; body: Block[] }
  | { type: "let"; name: string; value: Expr; body: Block[] }
  | { type: "spawn"; pattern: SpawnPattern; spellRef: string; inject?: Record<string, Expr> }
  | { type: "beam.pierce"; perHit: Block[]; endpoint?: Block[] }
  | { type: "event_inherited" }
  | { type: "raw_gml"; code: string };

// ── Spawn pattern (skill.onCast → birth logic) ─────────────

export type SpawnPattern =
  | { type: "single" }
  | { type: "impact"; position?: "self" | "target" }
  | { type: "grid"; radius: number; center: "caster" | "target"; skipCenter?: boolean; filter?: "passable" | "water" | "passable_water"; centerInject?: Record<string, Expr>; edgeInject?: Record<string, Expr>; centerBlocks?: Block[]; edgeBlocks?: Block[] }
  | { type: "multi_bolt"; count: Expr };

// ── Charge template config ──────────────────────────────────

export interface ChargeStatBoost {
  key: string;            // "Weapon_Damage", "Hit_Chance", etc.
  value: Expr;            // amount
  mode: "add" | "set";   // += or = (restore always uses saved value)
}

export interface ChargeConfig {
  /** Temporary stat changes during the charge attack */
  statBoosts: ChargeStatBoost[];
  /** Blocks inserted before scr_skill_attack (for conditional modifiers) */
  preAttack?: Block[];
  /** Animation sprite references { hit, fail, miss } */
  animations: { hit: number; fail: number; miss: number };
  /** Whether to stop all charge instances on first hit */
  stopOnHit: boolean;
  /** Debuff applied on obstacle/non-unit collision */
  failEffect: { ref: number; duration: number };
}

// ── Event slots ─────────────────────────────────────────────

/**
 * Event slot names mapping to GML event files.
 * Each slot has different context bindings available.
 */
export type EventSlot =
  // Buff slots — verified via dispatch chain tracing (2026-04-11)
  | "buff.onTick"          // Other_10: per-turn tick (c_buff base class)
  | "buff.onDamageTaken"   // Other_11: after HP deducted (scr_simple_damage → eu(1))
  | "buff.onDealDamage"    // Other_12: attacker's buffs after dealing damage (scr_damage → eu(2))
  | "buff.onHitReceived"   // Other_13: defender's buffs on hit received (scr_damage → eu(3))
  | "buff.onCallback"      // Other_14: specific buff callback (scr_skill_call_buff → eu(4))
  | "buff.statRecalc"      // Other_15: self-dispatched stat recalculation (eu(5))
  | "buff.onPreAttack"     // Other_20: before attack modifiers apply
  | "buff.onKill"          // Other_19: when owner kills an enemy
  // Passive slots
  | "passive.onCast"     // Other_13: per-passive dispatch (scr_skill_call_passive)
  | "passive.onDefend"   // Other_14: after defense
  | "passive.onAttack"   // Other_15: after attack
  | "passive.onTurnCalc" // Other_16: dynamic stat recalc each turn
  | "passive.formula"    // Other_17: ds_map stat formulas
  | "passive.onLearn"    // Other_18: when skill is first learned
  | "passive.onKill"     // Other_19: on kill
  | "passive.onPreAttack"// Other_20: pre-attack stat mods
  | "passive.onDamaged"  // Other_22: on damage taken
  | "passive.onDealDamage" // Other_12: after dealing damage (scr_damage → eu(2))
  // Spell-derived slots — event number resolved by entity kind (see generate-dsl.ts)
  | "spell.onHit"        // Primary hit handler (event varies by kind)
  | "spell.ext1"         // Extension slot 1 (no inherent semantics, self-orchestrated)
  | "spell.ext2"         // Extension slot 2 (no inherent semantics, self-orchestrated)
  // Birth slots — o_spellbirth hierarchy
  | "birth.onSpawn"      // Other_10: spawn spell instance + inject vars
  // Tile slots — c_tile_mark → o_mark_spell_damage hierarchy
  | "tile.onTick"        // Other_10: per-turn duration/effect
  | "tile.onHit"         // Other_11: damage to stepped-on unit (scr_skill_damage)
  | "tile.onExpire"      // Other_7: before destroy/cleanup
  // Skill slots — active skill orchestrator
  | "skill.formula"      // Other_17: ds_map stat formulas (same as passive.formula)
  | "skill.onCast";      // birth.Other_10: spawn pattern + cast-time modifiers

// ── Spell-derived kinds ──────────────────────────────────────
//
// Each spell-derived kind maps to a distinct GML base class:
//   shell:   o_shell_damage — collision dispatch (Other_10 = onHit)
//   aoe:     o_aoe_spell / animated / multiturn — zone dispatch (Other_10 = onHit)
//   impact:  o_spellimpact_damage — Step_0 dispatch (Other_11 = onHit)
//   birth:   o_spellbirth — spawn orchestrator (Other_10 = onSpawn)
//   target:  o_target_spell — Alarm_0 timer dispatch (Alarm_0 = onHit)

// ── Handler guards (spell infrastructure) ───────────────────

/**
 * Declarative guard prelude for spell handlers (early-exit only).
 * - "instance": early exit if !instance_exists(owner) || !instance_exists(target)
 * - "ownerExists": early exit if !instance_exists(owner) — melee spells
 * - "playerExists": early exit if !instance_exists(o_player)
 * - "notExecute": early exit if is_execute (tile/birth common guard)
 * - "pointExists": early exit if !instance_exists(point) (birth objects)
 */
export type HandlerGuard = "instance" | "ownerExists" | "playerExists" | "notExecute" | "pointExists";

// ── Event handler ───────────────────────────────────────────

export interface EventHandler {
  slot: EventSlot;
  /** Declarative guards applied before/around blocks (spell infrastructure) */
  guards?: HandlerGuard[];
  /** Context bindings available in this slot (for UI hints) */
  blocks: Block[];
}

// ── Entity definition ───────────────────────────────────────

export interface DslEntity {
  /** Entity kind — each maps to a distinct GML base class + event layout */
  kind: "buff" | "passive" | "shell" | "aoe" | "impact" | "birth" | "target" | "tile" | "skill";
  /** Object name (e.g. "o_b_accurate", "o_pass_skill_bladestorm") */
  name: string;
  /** Display name for UI */
  displayName?: string;
  /** Typed state variables (codegen → Create_0 instance vars) */
  state?: StateVar[];
  /** Event handlers */
  handlers: EventHandler[];
}
