/**
 * BLOCK_ALGEBRA — metadata table for BehaviorBlock kinds.
 *
 * Three-layer architecture:
 *   1. buffEvents  — declarative: which events a kind projects to (data-driven)
 *   2. emitBlock   — imperative: per-kind GML generation (case-by-case in generate-buff.ts)
 *   3. assemble    — per-event boilerplate wrapping (generate-buff.ts)
 *
 * Phase 1: buffEvents drives the generic compilation loop; phase/commutative/idempotent recorded but not enforced.
 * Phase 2: enforcement via lint + auto-sort + write-set disjointness check.
 */

import type { BehaviorBlock } from "./skill";

/** Buff event slots that BehaviorBlocks can project to. */
export type BuffEventSlot = "Other_10" | "Other_15" | "Alarm_2" | "Other_21";

export interface BlockMeta {
  phase: number;
  commutative: boolean;
  idempotent: boolean;
  reads: ReadonlySet<string>;
  writes: ReadonlySet<string>;
  /** Which buff events this block kind projects GML fragments into. Empty = spell-only or escape-hatch. */
  buffEvents: readonly BuffEventSlot[];
}

export const BLOCK_ALGEBRA: Record<BehaviorBlock["kind"], BlockMeta> = {
  weapon_attack:      { phase: 10, commutative: false, idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.hp", "hit_result"]),  buffEvents: [] },
  magic_damage:       { phase: 10, commutative: false, idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.hp", "damage_vars"]), buffEvents: [] },
  apply_buff:         { phase: 20, commutative: true,  idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.buffs"]),             buffEvents: ["Other_10"] },
  chance_effect:      { phase: 20, commutative: true,  idempotent: false, reads: new Set(["hit_result"]),    writes: new Set(["target.state"]),             buffEvents: ["Other_10"] },
  knockback:          { phase: 20, commutative: true,  idempotent: true,  reads: new Set(["target.alive"]),  writes: new Set(["target.pos"]),               buffEvents: ["Other_10"] },
  bleed_check:        { phase: 20, commutative: true,  idempotent: false, reads: new Set(["hit_result"]),    writes: new Set(["target.bleed"]),             buffEvents: ["Other_10"] },
  temp_stat_mod:      { phase: 20, commutative: true,  idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.stat"]),              buffEvents: ["Other_10"] },
  self_damage:        { phase: 30, commutative: true,  idempotent: false, reads: new Set(["owner.alive"]),   writes: new Set(["owner.hp"]),                 buffEvents: ["Other_10"] },
  mp_drain:           { phase: 30, commutative: true,  idempotent: false, reads: new Set([]),                writes: new Set(["target.mp"]),                buffEvents: ["Other_10"] },
  stage_scaling_stat: { phase: 20, commutative: true,  idempotent: false, reads: new Set(["buff.stage"]),    writes: new Set(["data.*"]),                   buffEvents: ["Other_15"] },
  per_turn_heal:      { phase: 20, commutative: true,  idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.hp"]),                buffEvents: ["Other_10"] },
  per_turn_body_heal: { phase: 20, commutative: true,  idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.body"]),              buffEvents: ["Other_10"] },
  init_stat:          { phase: 0,  commutative: true,  idempotent: true,  reads: new Set([]),                writes: new Set(["data.*"]),                   buffEvents: ["Alarm_2"] },
  animation:          { phase: 40, commutative: true,  idempotent: false, reads: new Set([]),                writes: new Set(["visual"]),                   buffEvents: ["Other_21"] },
  custom:             { phase: 20, commutative: false, idempotent: false, reads: new Set(["*"]),             writes: new Set(["*"]),                        buffEvents: [] },
};
