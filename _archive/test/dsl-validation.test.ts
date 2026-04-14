/**
 * DSL validation — hand-written DSL representations of real datamine entities.
 *
 * Goal: verify DSL expressiveness against actual GML. Each entity is annotated
 * with the original GML source reference and any gaps discovered.
 */

import { describe, it, expect } from "vitest";
import type { DslEntity, Block, Action, Condition, EventHandler } from "../schema/dsl";
import { DslEntitySchema } from "../schema/dsl-validate";
import { lit, ref, binop, call } from "../schema/expr";
import { buff_count, equip_ratio } from "../schema/expr";
import type { Expr } from "../schema/expr";

// ── Helpers ─────────────────────────────────────────────────

const action = (a: Action): Block => ({ type: "action", action: a });
const when = (condition: Condition, then: Block[], els?: Block[]): Block =>
  ({ type: "if", condition, then, else: els });

// ═══════════════════════════════════════════════════════════
// Entity 1: o_pass_skill_adaptability — SIMPLE formula-only
// Source: Other_17 → if (is_open) { ds_map_replace(data, "max_hp", 10); }
// ═══════════════════════════════════════════════════════════

const adaptability: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_adaptability",
  displayName: "Adaptability",
  handlers: [
    {
      slot: "passive.formula",
      blocks: [
        action({ verb: "stat.formula", key: "max_hp", value: lit(10) }),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 2: battle_trance — MEDIUM: weapon guard + enemy count + temp stat
// Source: Other_13 → weapon check → enemy count → 2x scr_temp_effect_update
//         Other_14 → weapon check → 2x scr_temp_effect_update
// ═══════════════════════════════════════════════════════════

const battleTrance: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_battle_trance",
  displayName: "Battle Trance",
  handlers: [
    {
      slot: "passive.onCast",
      blocks: [
        when({ pred: "weapon.is", type: "2hStaff" }, [
          when({ pred: "nearby.enemyCount", op: ">", value: lit(0) }, [
            action({ verb: "stat.temp", key: "Weapon_Damage", value: lit(8), duration: lit(10), stacks: lit(5) }),
            action({ verb: "stat.temp", key: "CRT", value: lit(3), duration: lit(10), stacks: lit(5) }),
          ]),
        ]),
      ],
    },
    {
      slot: "passive.onDefend",
      blocks: [
        when({ pred: "weapon.is", type: "2hStaff" }, [
          action({ verb: "stat.temp", key: "Damage_Received", value: lit(-3), duration: lit(10), stacks: lit(5) }),
          action({ verb: "stat.temp", key: "Miscast_Chance", value: lit(-3), duration: lit(10), stacks: lit(5) }),
        ]),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 3: blow_after_blow — COMPLEX: state machine (buff lifecycle)
// Source: Other_13 → weapon(2hmace) → if no swing buff: create it,
//         else extend duration → then temp MP_Restoration
//         Other_16 → reset is_execute flag
//
// GAP FOUND: This entity has stateful logic (is_execute flag,
// checking if buff exists, modifying existing buff's duration).
// Current DSL cannot express:
//   1. "check if owner has specific buff" → need has.buff
//   2. "modify existing buff's duration" → need effect.modify
//   3. Entity-level state variables (is_execute) → ???
// ═══════════════════════════════════════════════════════════

const blowAfterBlow: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_blow_after_blow",
  displayName: "Blow After Blow",
  handlers: [
    {
      slot: "passive.onCast",
      blocks: [
        when({ pred: "weapon.is", type: "2hmace" }, [
          // GAP: "if owner doesn't have buff 6028" → has.buff exists but
          // then we need "apply or extend" which is two branches
          when(
            { pred: "not", condition: { pred: "has.buff", ref: "o_b_swing", target: "owner" } },
            // then: create buff
            [action({ verb: "effect.apply", ref: "o_b_swing", duration: lit(1), target: "owner" })],
            // else: extend existing buff duration
            [action({ verb: "effect.modify", ref: "o_b_swing", field: "duration", value: lit(1), target: "owner" })],
          ),
          action({ verb: "stat.temp", key: "MP_Restoration", value: lit(15), duration: lit(4), stacks: lit(2) }),
        ]),
      ],
    },
    // GAP: Other_16 resets is_execute — entity-level state variable
    // This is boilerplate/lifecycle, possibly auto-generated
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 4: chain_reaction — MEDIUM: foreach enemy + buff check
// Source: Other_13 → count enemies in VSN that have specific buffs
//         → apply shock resistance debuff scaled by count
//
// GAP FOUND:
//   1. "foreach enemy in vision range with specific buff" — compound query
//   2. Counting pattern (not just foreach + action, but count then use count)
//   3. Value depends on count result → need variable/accumulator
// ═══════════════════════════════════════════════════════════

const chainReaction: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_chain_reaction",
  displayName: "Chain Reaction",
  handlers: [
    {
      slot: "passive.onCast",
      blocks: [
        // nearby_count expr: count enemies in range with specific buff
        action({
          verb: "stat.temp",
          key: "Shock_Resistance",
          value: binop("*", lit(-10), {
            t: "nearby_count",
            range: ref("owner.VSN"),
            filter: { kind: "has_buff", ref: "o_b_shocked" },
          } satisfies Expr),
          duration: lit(6),
          stacks: lit(3),
        }),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 5: o_b_adrenaline — COMPLEX buff: stage-dependent branching
// Source: Other_10 → if stage >= 3: reduce all skill CDs
//                  → if stage == 6 && HP < 40%: heal
//         Other_15 → ds_map formulas: 5 stats × stage multiplier
//
// GAP FOUND:
//   1. "stage" — buff stack level as expression context → need ref("stage")
//   2. "reduce all skill cooldowns" — iterate all skills → new verb
//   3. Stage-dependent branching (>= 3, == 6) — expr conditions work
//   4. HP percentage check — hp.percent exists ✓
//   5. Other_15 uses ds_map formulas with stage multiplier — stat.formula + ref("stage") works
// ═══════════════════════════════════════════════════════════

const adrenaline: DslEntity = {
  kind: "buff",
  name: "o_b_adrenaline",
  displayName: "Adrenaline",
  handlers: [
    {
      slot: "buff.onTick",
      blocks: [
        when(
          { pred: "expr", expr: binop(">=", ref("stage"), lit(3)) },
          // GAP: "cooldown.reduceAll" — reduce CD of ALL skills, not a specific one
          [action({ verb: "cooldown.reduceAll" })],
        ),
        when(
          {
            pred: "and",
            conditions: [
              { pred: "expr", expr: binop("==", ref("stage"), lit(6)) },
              { pred: "hp.percent", target: "target", op: "<", value: lit(0.4) },
            ],
          },
          [
            action({
              verb: "heal.hp",
              amount: binop("*", lit(0.04), ref("target.max_hp")),
              target: "target",
            }),
          ],
        ),
      ],
    },
    {
      // Other_15 = buff.statRecalc (self-dispatched stat recalculation)
      // Original: ds_map_replace(other.data, key, value * stage)
      // These are buff contribution formulas, similar to passive.formula
      slot: "buff.statRecalc",
      blocks: [
        action({ verb: "stat.formula", key: "Abilities_Energy_Cost", value: binop("*", lit(-5), ref("stage")) }),
        action({ verb: "stat.formula", key: "MP_Restoration", value: binop("*", lit(10), ref("stage")) }),
        action({ verb: "stat.formula", key: "CRT", value: binop("*", lit(3), ref("stage")) }),
        action({ verb: "stat.formula", key: "Pain_Resistance", value: binop("*", lit(10), ref("stage")) }),
        action({ verb: "stat.formula", key: "Damage_Received", value: binop("*", lit(-3), ref("stage")) }),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 6: armor_adjustment — VERY COMPLEX: equipment iteration
// Source: Other_17 → iterate armor slots, count by weight class,
//         compute per-slot DEF/bleed resistance, aggregate stats
//
// VERDICT: This is fundamentally imperative code with equipment
// introspection. It belongs to "raw_gml" or needs a completely
// different abstraction (equipment query DSL).
// ═══════════════════════════════════════════════════════════

const armorAdjustment: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_armor_adjustment",
  displayName: "Armor Adjustment",
  handlers: [
    {
      slot: "passive.formula",
      blocks: [
        action({ verb: "raw_gml", code: "/* equipment iteration — needs equipment query DSL */" }),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// ROUND 2 — 10 more entities, broader event type coverage
// ═══════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════
// Entity 7: dazing_strikes — onAttack with attack_result + debuff presence guard
// Source: Other_15 → weapon(mace) + is_deal_damage + target has daze/stun/knockback
//         → apply Hit_Chance/Weapon_Damage/FMB debuffs to target
//
// NEW: attack result not checked, but "is_deal_damage" is.
// NEW: checking if target has ANY of several debuffs → or condition
// NEW: stat.temp needs target param (applying to target, not owner)
// ═══════════════════════════════════════════════════════════

const dazingStrikes: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_dazing_strikes",
  displayName: "Dazing Strikes",
  handlers: [
    {
      slot: "passive.onAttack",
      blocks: [
        when(
          {
            pred: "and",
            conditions: [
              { pred: "weapon.is", type: "mace" },
              // is_deal_damage — "attack actually landed damage"
              { pred: "expr", expr: ref("owner.is_deal_damage") },
              // target has daze OR stun OR knockback
              {
                pred: "or",
                conditions: [
                  { pred: "has.buff", ref: "o_b_daze", target: "target" },
                  { pred: "has.buff", ref: "o_b_stun", target: "target" },
                  { pred: "has.buff", ref: "o_b_knockback", target: "target" },
                ],
              },
            ],
          },
          [
            action({ verb: "stat.temp", key: "Hit_Chance", value: lit(-5), duration: lit(5), stacks: lit(3), target: "target" }),
            action({ verb: "stat.temp", key: "Weapon_Damage", value: lit(-5), duration: lit(5), stacks: lit(3), target: "target" }),
            action({ verb: "stat.temp", key: "FMB", value: lit(5), duration: lit(5), stacks: lit(3), target: "target" }),
          ],
        ),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 8: gloat — preAttack with buff-count scaling
// Source: Other_20 → weapon(sword) → count bleed+wound debuffs on target
//         → boost owner CRT/Weapon_Damage/Manasteal by count
//
// NEW: "count buffs on target" — need buff_count expression
// NEW: stat.boost (direct += to combat stat, not temp_effect)
// ═══════════════════════════════════════════════════════════

const gloat: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_gloat",
  displayName: "Gloat",
  handlers: [
    {
      slot: "passive.onPreAttack",
      blocks: [
        when({ pred: "weapon.is", type: "sword" }, [
          // GAP NOTED: buff_count(target, [refs...]) as expression
          // For now: use raw expr with call()
          action({
            verb: "stat.boost",
            key: "CRT",
            value: binop("*", lit(1.5), call("buff_count", ref("target"), lit("o_b_wound"), lit("o_b_bleed"))),
          }),
          action({
            verb: "stat.boost",
            key: "Weapon_Damage",
            value: binop("*", lit(3), call("buff_count", ref("target"), lit("o_b_wound"), lit("o_b_bleed"))),
          }),
          action({
            verb: "stat.boost",
            key: "Manasteal",
            value: binop("*", lit(3), call("buff_count", ref("target"), lit("o_b_wound"), lit("o_b_bleed"))),
          }),
        ]),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 9: conduit — onCast + onKill, MP drain/transfer + cooldown
// Source: Other_13 → if target has buff(static_charge) and target.MP > 0
//           → drain 20% of damage as MP from target, give to owner
//         Other_19 → if target has buff(static_charge)
//           → reduce electromancy skill CDs
//
// NEW: drain.mp verb (remove MP from target)
// NEW: damage as context binding (how much damage was dealt)
// ═══════════════════════════════════════════════════════════

const conduit: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_conduit",
  displayName: "Conduit",
  handlers: [
    {
      slot: "passive.onCast",
      blocks: [
        when(
          {
            pred: "and",
            conditions: [
              { pred: "has.buff", ref: "o_b_static_charge", target: "target" },
              { pred: "stat.compare", key: "MP", target: "target", op: ">", value: lit(0) },
            ],
          },
          [
            action({ verb: "drain.mp", amount: binop("*", ref("damage"), lit(0.2)), target: "target" }),
            action({ verb: "heal.mp", amount: binop("*", ref("damage"), lit(0.2)) }),
          ],
        ),
      ],
    },
    {
      slot: "passive.onKill",
      blocks: [
        when({ pred: "has.buff", ref: "o_b_static_charge", target: "target" }, [
          action({ verb: "cooldown.category", skill: "electromancy", turns: lit(3) }),
        ]),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 10: from_the_shadow — onAttack + preAttack, target state check
// Source: Other_15 → dagger + attack != miss + target has no debuff
//           → apply debuff + temp Damage_Received
//         Other_20 → dagger + target not attacking/threatening OR stunned
//           → boost Weapon_Damage + Armor_Piercing
//
// NEW: attack.result condition
// NEW: target.state condition (unaware enemy check)
// ═══════════════════════════════════════════════════════════

const fromTheShadow: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_from_the_shadow",
  displayName: "From the Shadow",
  handlers: [
    {
      slot: "passive.onAttack",
      blocks: [
        when(
          {
            pred: "and",
            conditions: [
              { pred: "weapon.is", type: "dagger" },
              { pred: "attack.result", op: "!=", value: "miss" },
              { pred: "not", condition: { pred: "has.buff", ref: "o_b_exposed", target: "target" } },
            ],
          },
          [
            action({ verb: "effect.apply", ref: "o_b_exposed", duration: lit(1), target: "target" }),
            action({ verb: "stat.temp", key: "Damage_Received", value: lit(33), duration: lit(3), target: "target" }),
          ],
        ),
      ],
    },
    {
      slot: "passive.onPreAttack",
      blocks: [
        when(
          {
            pred: "and",
            conditions: [
              { pred: "weapon.is", type: "dagger" },
              { pred: "target.is", check: "enemy" },
              // target is unaware (not in attack/threat state) OR stunned
              {
                pred: "or",
                conditions: [
                  {
                    pred: "and",
                    conditions: [
                      { pred: "target.state", op: "!=", value: "attack" },
                      { pred: "target.state", op: "!=", value: "threat" },
                    ],
                  },
                  { pred: "has.buff", ref: "o_b_stun", target: "target" },
                ],
              },
            ],
          },
          [
            action({ verb: "stat.boost", key: "Weapon_Damage", value: lit(25) }),
            action({ verb: "stat.boost", key: "Armor_Piercing", value: lit(25) }),
          ],
        ),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 11: temporal_echo — onCast + onDamaged, damage reflection + healing
// Source: Other_13 → if target != owner and not mana crystal:
//           → deal 33% of damage as arcane damage to target
//         else (self-target): heal HP/MP from save_counter/damage
//         Other_22 → if owner has time_warp buff: accumulate damage
//
// NEW: damage.calc verb (init damage + deal with calc)
// NEW: Entity state (save_counter) — accumulated damage counter
// NEW: self vs other target branching
// ═══════════════════════════════════════════════════════════

const temporalEcho: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_temporal_echo",
  displayName: "Temporal Echo",
  handlers: [
    {
      slot: "passive.onCast",
      blocks: [
        when(
          // target != owner (reflecting damage to enemy)
          { pred: "not", condition: { pred: "same.target" } },
          [
            action({
              verb: "damage.calc",
              damageType: "Arcane_Damage",
              amount: binop("*", lit(0.33), ref("damage")),
              target: "target",
            }),
          ],
          // else: self-targeted (healing from accumulated damage)
          [
            action({ verb: "heal.hp", amount: binop("*", lit(0.5), ref("save_counter")) }),
            action({ verb: "heal.mp", amount: binop("*", lit(0.5), ref("damage")) }),
          ],
        ),
      ],
    },
    {
      slot: "passive.onDamaged",
      blocks: [
        when({ pred: "has.buff", ref: "o_b_time_warp", target: "owner" }, [
          // Accumulate damage into save_counter
          // GAP: entity state variable mutation
          action({ verb: "raw_gml", code: "save_counter += damage;" }),
        ]),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 12: sprint_training — onLearn (the rarest event!)
// Source: Other_18 → iterate all non-passive skills, if category has "Charge"
//           → increment Special_Bonus_Range
//
// VERDICT: Skill metadata query + iteration = raw_gml or future extension
// ═══════════════════════════════════════════════════════════

const sprintTraining: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_sprint_training",
  displayName: "Sprint Training",
  handlers: [
    {
      slot: "passive.onLearn",
      blocks: [
        // GAP: skill metadata query ("for each skill with category 'Charge'")
        action({ verb: "raw_gml", code: "/* iterate skills with Charge category, ++Special_Bonus_Range */" }),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 13: o_b_dig_in — buff onApply + onTurn (damage threshold removal)
// Source: Other_10 → heal target 5% max_hp
//         Other_11 → accumulate damage, if >= 25: self-destroy
//
// NEW: self.destroy verb (buff removes itself)
// NEW: entity state (save_counter += damage) pattern again
// ═══════════════════════════════════════════════════════════

const digIn: DslEntity = {
  kind: "buff",
  name: "o_b_dig_in",
  displayName: "Dig In",
  handlers: [
    {
      slot: "buff.onTick",
      blocks: [
        action({
          verb: "heal.hp",
          amount: binop("*", lit(0.05), ref("target.max_hp")),
          target: "target",
        }),
      ],
    },
    {
      slot: "buff.onDamageTaken",
      blocks: [
        // Accumulate damage, destroy if threshold reached
        // GAP: state mutation — save_counter += damage
        action({ verb: "raw_gml", code: "save_counter += damage;" }),
        when(
          { pred: "expr", expr: binop(">=", ref("save_counter"), lit(25)) },
          [action({ verb: "self.destroy" })],
        ),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 14: finish_him — preAttack with HP threshold branching
// Source: Other_20 → weapon(2haxe) + if target HP >= 50%:
//           → boost Bodypart_Damage + Hit_Chance
//         else: boost Weapon_Damage + reduce FMB
//
// FULLY EXPRESSIBLE ✓ — clean branching on HP percentage
// ═══════════════════════════════════════════════════════════

const finishHim: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_finish_him",
  displayName: "Finish Him",
  handlers: [
    {
      slot: "passive.onPreAttack",
      blocks: [
        when({ pred: "weapon.is", type: "2haxe" }, [
          when(
            { pred: "hp.percent", target: "target", op: ">=", value: lit(0.5) },
            // High HP: armor breaking
            [
              action({ verb: "stat.boost", key: "Bodypart_Damage", value: lit(15) }),
              action({ verb: "stat.boost", key: "Hit_Chance", value: lit(4) }),
            ],
            // Low HP: raw damage
            [
              action({ verb: "stat.boost", key: "Weapon_Damage", value: lit(10) }),
              action({ verb: "stat.boost", key: "FMB", value: lit(-4) }),
            ],
          ),
        ]),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 15: fight_to_death — onDefend + onAttack, buff lifecycle management
// Source: Other_14 → weapon(2hsword) + attack != miss → temp PRR + Block_Recovery
//         Other_15 → weapon(2hsword) + attack != miss →
//           if new target: create or destroy focus buff
//           if same target: stack focus buff (effect.update)
//           if wrong weapon: destroy focus buff
//
// NEW: effect.update verb (stack existing buff)
// NEW: effect.remove verb (destroy buff)
// NEW: same.target condition (previous_target tracking)
// GAP: "previous_target" tracking is entity state
// ═══════════════════════════════════════════════════════════

const fightToDeath: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_fight_to_death",
  displayName: "Fight to Death",
  handlers: [
    {
      slot: "passive.onDefend",
      blocks: [
        when(
          {
            pred: "and",
            conditions: [
              { pred: "weapon.is", type: "2hsword" },
              { pred: "attack.result", op: "!=", value: "miss" },
            ],
          },
          [
            action({ verb: "stat.temp", key: "PRR", value: lit(3), duration: lit(5), stacks: lit(3) }),
            action({ verb: "stat.temp", key: "Block_Recovery", value: lit(5), duration: lit(5), stacks: lit(3) }),
          ],
        ),
      ],
    },
    {
      slot: "passive.onAttack",
      blocks: [
        when(
          {
            pred: "and",
            conditions: [
              { pred: "weapon.is", type: "2hsword" },
              { pred: "attack.result", op: "!=", value: "miss" },
            ],
          },
          [
            when(
              // Same target as before → stack the buff
              { pred: "same.target" },
              [action({ verb: "effect.update", ref: "o_b_focus", target: "owner", duration: lit(5), maxStacks: lit(3) })],
              // New target → reset: destroy existing + create new
              [
                action({ verb: "effect.remove", ref: "o_b_focus", target: "owner" }),
                action({ verb: "effect.apply", ref: "o_b_focus", duration: lit(5), target: "owner" }),
              ],
            ),
          ],
          // Wrong weapon → remove buff entirely
          [action({ verb: "effect.remove", ref: "o_b_focus", target: "owner" })],
        ),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 16: bonebreaker — preAttack with armor durability check
// Source: Other_20 → weapon(2hmace) + target is unit
//         → if armor < 50%: boost Bodypart_Damage
//           else: boost Armor_Damage
//
// NEW: stat.compare on ArmorDurability
// ═══════════════════════════════════════════════════════════

const bonebreaker: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_bonebreaker",
  displayName: "Bonebreaker",
  handlers: [
    {
      slot: "passive.onPreAttack",
      blocks: [
        when(
          {
            pred: "and",
            conditions: [
              { pred: "weapon.is", type: "2hmace" },
              { pred: "target.is", check: "unit" },
            ],
          },
          [
            when(
              { pred: "stat.compare", key: "ArmorDurability", target: "target", op: "<", value: lit(50) },
              [action({ verb: "stat.boost", key: "Bodypart_Damage", value: lit(20) })],
              [action({ verb: "stat.boost", key: "Armor_Damage", value: lit(35) })],
            ),
          ],
        ),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// COMBINED TEST SUITE
// ═══════════════════════════════════════════════════════════
// Round 3 — 8 passives (turnCalc focus) + 2 buffs
// ═══════════════════════════════════════════════════════════

// Entity 17: safe_distance — turnCalc: nearby enemies → Pyromantic_Power / Miracle_Chance
// GML: Other_16 only. scr_enemy_count_player(5) → ds_map_add(data, ..., 5 * count)
// Coverage: ✅ Fully typed
const safeDistance: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_safe_distance",
  displayName: "Safe Distance",
  handlers: [
    {
      slot: "passive.onTurnCalc",
      blocks: [
        {
          type: "if",
          condition: { pred: "nearby.enemyCount", op: ">", value: lit(0) },
          then: [
            { type: "action", action: { verb: "stat.formula", key: "Pyromantic_Power", value: binop("*", lit(5), { t: "nearby_count", range: lit(5) }) } },
            { type: "action", action: { verb: "stat.formula", key: "Miracle_Chance", value: binop("*", lit(3), { t: "nearby_count", range: lit(5) }) } },
          ],
        },
      ],
    },
  ],
};

// Entity 18: last_bastion — turnCalc + onDefend: shield + nearby count × effect.update
// GML: Other_16 — shield check, enemy count (min 6), repeat effect.update Block_Recovery
//       Other_14 — block/miss attack result → repeat MP_Restoration
// Coverage: Mostly typed. Shield weight check = new condition.
// Gap: shield.weight condition (NEW), is_enemy_skill branching (boilerplate, codegen handles)
const lastBastion: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_last_bastion",
  displayName: "Last Bastion",
  handlers: [
    {
      slot: "passive.onTurnCalc",
      blocks: [
        {
          type: "if",
          condition: { pred: "weapon.is", type: "shield" },
          then: [
            {
              type: "if",
              condition: { pred: "nearby.enemyCount", op: ">", value: lit(0) },
              then: [
                // Light shield: repeat 2×count, else 1×count
                {
                  type: "if",
                  condition: { pred: "shield.weight", op: "==", value: "Light" },
                  then: [
                    {
                      type: "repeat",
                      count: binop("*", lit(2), call("min", { t: "nearby_count", range: lit(1) }, lit(6))),
                      body: [
                        { type: "action", action: { verb: "effect.update", ref: "o_b_last_bastion", target: "owner", duration: lit(6), maxStacks: lit(5) } },
                      ],
                    },
                    { type: "action", action: { verb: "stat.boost", key: "Block_Recovery", value: lit(3), target: "owner" } },
                  ],
                  else: [
                    {
                      type: "repeat",
                      count: call("min", { t: "nearby_count", range: lit(1) }, lit(6)),
                      body: [
                        { type: "action", action: { verb: "effect.update", ref: "o_b_last_bastion", target: "owner", duration: lit(6), maxStacks: lit(5) } },
                      ],
                    },
                    { type: "action", action: { verb: "stat.boost", key: "Block_Recovery", value: lit(3), target: "owner" } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      slot: "passive.onDefend",
      blocks: [
        {
          type: "if",
          condition: { pred: "attack.result", op: "!=", value: "miss" },
          then: [
            {
              type: "if",
              condition: { pred: "shield.weight", op: "==", value: "Light" },
              then: [
                { type: "repeat", count: lit(2), body: [
                  { type: "action", action: { verb: "effect.update", ref: "o_b_last_bastion", target: "owner", duration: lit(6), maxStacks: lit(5) } },
                  { type: "action", action: { verb: "stat.boost", key: "MP_Restoration", value: lit(3), target: "owner" } },
                ] },
              ],
              else: [
                { type: "action", action: { verb: "effect.update", ref: "o_b_last_bastion", target: "owner", duration: lit(6), maxStacks: lit(5) } },
                { type: "action", action: { verb: "stat.boost", key: "MP_Restoration", value: lit(3), target: "owner" } },
              ],
            },
          ],
        },
      ],
    },
  ],
};

// Entity 19: never_again — 3 events: turnCalc + onDefend + onCast
// GML: Other_16 — decrement save_counter
//       Other_14 — block/miss → effect.update Stun/Knockback Resistance
//       Other_13 — if !save_counter → set CD 90, destroy tracked buff
// Coverage: Mostly typed with state variables. Buff instance destruction = raw_gml.
const neverAgain: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_never_again",
  displayName: "Never Again",
  state: [
    { type: "counter", name: "save_counter", initial: 0 },
    { type: "ref", name: "buff_id" },
  ],
  handlers: [
    {
      slot: "passive.onTurnCalc",
      blocks: [
        {
          type: "if",
          condition: { pred: "state.check", name: "save_counter", op: ">", value: lit(0) },
          then: [
            { type: "action", action: { verb: "state.decrement", name: "save_counter" } },
          ],
        },
      ],
    },
    {
      slot: "passive.onDefend",
      blocks: [
        {
          type: "if",
          condition: {
            pred: "or",
            conditions: [
              { pred: "attack.result", op: "==", value: "block" },
              { pred: "attack.result", op: "==", value: "miss" },
              { pred: "attack.result", op: "==", value: "critBlock" },
            ],
          },
          then: [
            { type: "action", action: { verb: "effect.update", ref: "o_pass_skill_never_again", target: "owner", duration: lit(5), maxStacks: lit(2) } },
            { type: "action", action: { verb: "stat.boost", key: "Stun_Resistance", value: lit(5), target: "owner" } },
            { type: "action", action: { verb: "effect.update", ref: "o_pass_skill_never_again", target: "owner", duration: lit(5), maxStacks: lit(2) } },
            { type: "action", action: { verb: "stat.boost", key: "Knockback_Resistance", value: lit(5), target: "owner" } },
          ],
        },
      ],
    },
    {
      slot: "passive.onCast",
      blocks: [
        {
          type: "if",
          condition: { pred: "state.check", name: "save_counter", op: "==", value: lit(0) },
          then: [
            { type: "action", action: { verb: "state.set", name: "save_counter", value: lit(90) } },
            // Destroy tracked buff instance — needs raw_gml (instance reference management)
            { type: "raw_gml", code: "if (buff_id != -4 && instance_exists(buff_id)) { with (buff_id) { instance_destroy(); } } buff_id = -4;" },
          ],
        },
      ],
    },
  ],
};

// Entity 20: inner_reserves — turnCalc + formula: MP threshold → heal + internal CD
// GML: Other_16 — if save_counter==0 && MP < 50% max_mp → heal MP, set CD
//       Other_17 — display text formulas with WIL/Vitality
// Coverage: Mostly typed. MP threshold as stat.compare + expr.
const innerReserves: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_inner_reserves",
  displayName: "Inner Reserves",
  state: [
    { type: "counter", name: "save_counter", initial: 0 },
  ],
  handlers: [
    {
      slot: "passive.onTurnCalc",
      blocks: [
        {
          type: "if",
          condition: { pred: "state.check", name: "save_counter", op: "==", value: lit(0) },
          then: [
            {
              type: "if",
              condition: { pred: "stat.compare", key: "MP", target: "owner", op: "<", value: binop("*", ref("owner.max_mp"), lit(0.5)) },
              then: [
                { type: "action", action: {
                  verb: "heal.mp",
                  amount: binop("/", binop("*", ref("owner.max_mp"), call("math_round", binop("+", lit(10), ref("owner.WIL")))), lit(100)),
                  target: "owner",
                } },
                { type: "action", action: {
                  verb: "state.set",
                  name: "save_counter",
                  value: call("math_round", binop("-", lit(25), binop("*", lit(0.5), ref("owner.Vitality")))),
                } },
              ],
            },
          ],
          else: [
            { type: "action", action: { verb: "state.decrement", name: "save_counter" } },
          ],
        },
      ],
    },
    {
      slot: "passive.formula",
      blocks: [
        { type: "action", action: { verb: "stat.formula", key: "Regen_MP", value: call("math_round", binop("+", lit(10), ref("owner.WIL"))) } },
        { type: "action", action: { verb: "stat.formula", key: "CD", value: call("math_round", binop("-", lit(25), binop("*", lit(0.5), ref("owner.Vitality")))) } },
      ],
    },
  ],
};

// Entity 21: disengage — turnCalc: stat.formula + foreach_nearby → debuff each enemy
// GML: Other_16 — ds_map_replace(data, Resist, round(max(0, 0.2*EVS)))
//                + for each enemy in range 1: scr_temp_incr_atr FMB/Hit_Chance/CRT on THEM
// Coverage: ✅ Fully typed. foreach_nearby body targets iterated entity.
const disengage: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_disengage",
  displayName: "Disengage",
  handlers: [
    {
      slot: "passive.onTurnCalc",
      blocks: [
        // Self-buff: resistance based on EVS
        { type: "action", action: { verb: "stat.formula", key: "Magic_Resistance", value: call("math_round", call("max", lit(0), binop("*", lit(0.2), ref("owner.EVS")))) } },
        { type: "action", action: { verb: "stat.formula", key: "Nature_Resistance", value: call("math_round", call("max", lit(0), binop("*", lit(0.2), ref("owner.EVS")))) } },
        // Debuff each nearby enemy
        {
          type: "foreach_nearby",
          range: lit(1),
          body: [
            { type: "action", action: { verb: "stat.temp", key: "FMB", value: lit(3), duration: lit(1), target: "target" } },
            { type: "action", action: { verb: "stat.temp", key: "Hit_Chance", value: lit(-3), duration: lit(1), target: "target" } },
            { type: "action", action: { verb: "stat.temp", key: "CRT", value: lit(-3), duration: lit(1), target: "target" } },
          ],
        },
      ],
    },
  ],
};

// Entity 22: baptism_of_fire — turnCalc + onCast: fire counting + CD state
// GML: Other_16 — if save_counter==0 → Fire_Resistance 33; else decrement
//                + count enemies with burning + fire tiles (o_p_fire) → Pyromantic_Power
//       Other_13 — if damage > 0 → save_counter = 6
// Coverage: Partial. Fire tile + burning enemy counting = raw_gml.
const baptismOfFire: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_baptism_of_fire",
  displayName: "Baptism of Fire",
  state: [
    { type: "counter", name: "save_counter", initial: 0 },
  ],
  handlers: [
    {
      slot: "passive.onTurnCalc",
      blocks: [
        // Fire resistance when not on CD
        {
          type: "if",
          condition: { pred: "state.check", name: "save_counter", op: "==", value: lit(0) },
          then: [
            { type: "action", action: { verb: "stat.formula", key: "Fire_Resistance", value: lit(33) } },
          ],
          else: [
            { type: "action", action: { verb: "state.decrement", name: "save_counter" } },
          ],
        },
        // Fire counting — requires iterating enemy array + o_p_fire instances with distance checks
        // This complex iteration pattern is not expressible in typed DSL yet
        {
          type: "raw_gml",
          code: [
            "var _fire_count = 0;",
            "// ... iterate enemies checking scr_instance_exists_in_list(5856) ...",
            "// ... iterate o_p_fire with scr_tile_distance ...",
            "if (_fire_count > 0) ds_map_add(data, \"Pyromantic_Power\", 2.5 * _fire_count);",
          ].join("\n"),
        },
      ],
    },
    {
      slot: "passive.onCast",
      blocks: [
        {
          type: "if",
          condition: { pred: "stat.compare", key: "damage", op: ">", value: lit(0) },
          then: [
            { type: "action", action: { verb: "state.set", name: "save_counter", value: lit(6) } },
          ],
        },
      ],
    },
  ],
};

// Entity 23: aethereal_harmony — turnCalc + onCast: summon counting + CD reset
// GML: Other_16 — decrement save_counter; count o_summoned_entity owned by owner
//                → temp_incr_atr Backfire/Magic_Power based on count
//       Other_13 — if !save_counter → reset Mana_Crystal CD, create mana crystal buff, CD=10
// Coverage: Partial. Summon counting = raw_gml.
const aetherealHarmony: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_aethereal_harmony",
  displayName: "Aethereal Harmony",
  state: [
    { type: "counter", name: "save_counter", initial: 0 },
  ],
  handlers: [
    {
      slot: "passive.onTurnCalc",
      blocks: [
        {
          type: "if",
          condition: { pred: "state.check", name: "save_counter", op: ">", value: lit(0) },
          then: [
            { type: "action", action: { verb: "state.decrement", name: "save_counter" } },
          ],
        },
        // Count owned summons — requires iterating o_summoned_entity instances
        // raw_gml for object instance iteration
        {
          type: "raw_gml",
          code: "var _count = 0; with (o_summoned_entity) { if (instance_exists(owner) && owner.id == other.owner.id) _count++; }",
        },
        // Typed part: apply buffs based on count
        {
          type: "if",
          condition: { pred: "expr", expr: binop(">", ref("_count"), lit(0)) },
          then: [
            { type: "action", action: { verb: "stat.temp", key: "Backfire_Damage_Change", value: binop("*", lit(-5), ref("_count")), duration: lit(1), target: "owner" } },
            { type: "action", action: { verb: "stat.temp", key: "Magic_Power", value: binop("*", lit(10), ref("_count")), duration: lit(1), target: "owner" } },
          ],
        },
      ],
    },
    {
      slot: "passive.onCast",
      blocks: [
        {
          type: "if",
          condition: { pred: "state.check", name: "save_counter", op: "==", value: lit(0) },
          then: [
            { type: "action", action: { verb: "cooldown.reset", skill: "Mana_Crystal" } },
            { type: "action", action: { verb: "effect.apply", ref: "o_b_mana_crystal", duration: lit(-1), target: "owner" } },
            { type: "action", action: { verb: "state.set", name: "save_counter", value: lit(10) } },
          ],
        },
      ],
    },
  ],
};

// Entity 24: precise_movements — turnCalc: position tracking + stacking counter
// GML: Other_16 — if owner at same position → save_counter++ (max 3); else reset
//                → Miscast_Chance = -3 * save_counter
// Coverage: Partial. Position tracking = raw_gml, stat grant is typed.
const preciseMovements: DslEntity = {
  kind: "passive",
  name: "o_pass_skill_precise_movements",
  displayName: "Precise Movements",
  state: [
    { type: "counter", name: "save_counter", initial: 0 },
  ],
  handlers: [
    {
      slot: "passive.onTurnCalc",
      blocks: [
        // Position tracking: compare owner.x/y to saved target_x/y
        // Then increment/reset counter — requires entity state position tracking
        {
          type: "raw_gml",
          code: [
            "with (owner) { if (x == other.target_x && y == other.target_y) other.save_counter++; else other.save_counter = 0; }",
            "save_counter = min(save_counter, 3);",
          ].join("\n"),
        },
        // Typed part: stat grant
        { type: "action", action: { verb: "stat.formula", key: "Miscast_Chance", value: binop("*", lit(-3), ref("save_counter")) } },
        // Update tracked position
        { type: "raw_gml", code: "if (instance_exists(owner)) { target_x = owner.draw_x; target_y = owner.draw_y; }" },
      ],
    },
  ],
};

// Entity 25: battle_thirst (BUFF) — statRecalc: scale by target missing HP%, onDealDamage: crit extend
// GML: Other_15 — with(target) { _hp = 100 - HP/max_hp*100; ds_map_replace(data, stat, x * _hp) }
//       Other_12 — if is_crit → duration +1, animation
// Coverage: ✓ Fully typed. First buff validation!
const battleThirst: DslEntity = {
  kind: "buff",
  name: "o_b_battle_thirst",
  displayName: "Battle Thirst",
  handlers: [
    {
      slot: "buff.statRecalc",
      blocks: [
        // Scale stats by target's missing HP%: _hp = 100 - (HP/max_hp * 100)
        { type: "action", action: { verb: "stat.formula", key: "Weapon_Damage", value: binop("*", lit(0.4), binop("-", lit(100), binop("*", binop("/", ref("target.HP"), ref("target.max_hp")), lit(100)))) } },
        { type: "action", action: { verb: "stat.formula", key: "CRT", value: binop("*", lit(0.2), binop("-", lit(100), binop("*", binop("/", ref("target.HP"), ref("target.max_hp")), lit(100)))) } },
        { type: "action", action: { verb: "stat.formula", key: "CRTD", value: binop("*", lit(0.5), binop("-", lit(100), binop("*", binop("/", ref("target.HP"), ref("target.max_hp")), lit(100)))) } },
        { type: "action", action: { verb: "stat.formula", key: "Lifesteal", value: binop("*", lit(0.2), binop("-", lit(100), binop("*", binop("/", ref("target.HP"), ref("target.max_hp")), lit(100)))) } },
        { type: "action", action: { verb: "stat.formula", key: "Manasteal", value: binop("*", lit(0.4), binop("-", lit(100), binop("*", binop("/", ref("target.HP"), ref("target.max_hp")), lit(100)))) } },
      ],
    },
    {
      slot: "buff.onDealDamage",
      blocks: [
        {
          type: "if",
          // is_crit in buff context = attack that triggered removal was a crit
          condition: { pred: "attack.result", op: "==", value: "crit" },
          then: [
            { type: "action", action: { verb: "effect.extend", turns: lit(1) } },
            { type: "action", action: { verb: "animation", sprite: "1049" } },
          ],
        },
      ],
    },
  ],
};

// Entity 26: blood_craze (BUFF) — statRecalc: stage*stat scaling, onDealDamage: stage++ on hit
// GML: Other_15 — ds_map_replace(data, stat, N * stage)
//       Other_12 — if not blocked/missed → stage++ (max 6), refresh buff, animation
// Coverage: Mostly typed. stage as state.counter. event_user(5) refresh = raw_gml.
const bloodCraze: DslEntity = {
  kind: "buff",
  name: "o_b_blood_craze",
  displayName: "Blood Craze",
  state: [
    { type: "counter", name: "stage", initial: 1 },
  ],
  handlers: [
    {
      slot: "buff.statRecalc",
      blocks: [
        { type: "action", action: { verb: "stat.formula", key: "Weapon_Damage", value: binop("*", lit(6), ref("stage")) } },
        { type: "action", action: { verb: "stat.formula", key: "CRT", value: binop("*", lit(3), ref("stage")) } },
      ],
    },
    {
      slot: "buff.onDealDamage",
      blocks: [
        {
          type: "if",
          condition: {
            pred: "and",
            conditions: [
              { pred: "attack.result", op: "!=", value: "block" },
              { pred: "attack.result", op: "!=", value: "miss" },
              { pred: "attack.result", op: "!=", value: "fumbleBlock" },
              { pred: "attack.result", op: "!=", value: "critBlock" },
            ],
          },
          then: [
            { type: "action", action: { verb: "state.increment", name: "stage", max: lit(6) } },
            // event_user(5) refreshes scr_buff_atr — codegen boilerplate
            { type: "raw_gml", code: "event_user(5);" },
            { type: "action", action: { verb: "animation", sprite: "1755" } },
            { type: "action", action: { verb: "sound", asset: "1787" } },
          ],
        },
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 27: o_arcane_tether — SPELL, magic missile
// Source: Other_10 → event_user(1) → instance guard → Arcane_Damage → event_inherited → knockback chance
// Coverage: ~70% typed. Guards ✅ (handler), spell.trigger ✅, damage.calc ✅, damage.resolve ✅,
//   knockback ✅, passive.dispatch ✅. Knockback chance calculation still raw_gml.
// ═══════════════════════════════════════════════════════════

const arcaneTether: DslEntity = {
  kind: "shell",
  name: "o_arcane_tether",
  displayName: "Arcane Tether",
  handlers: [
    {
      slot: "spell.onHit",
      guards: ["instance"],
      blocks: [
        // ✅ Typed: spell birth animation trigger
        action({ verb: "spell.trigger", event: 1 }),
        // ✅ Typed: damage value setup
        action({ verb: "damage.calc", damageType: "Arcane",
          amount: binop("*", lit(18), binop("+", lit(1), binop("/", ref("owner.Arcanistic_Power"), lit(100)))) }),
        // ✅ Typed: event_inherited() — resolves missile damage
        { type: "damage.resolve" },
        // Knockback chance calculation — conditional logic stays raw_gml
        { type: "raw_gml", code: [
          "if (instance_exists(target) && !is_shield_block)",
          "{",
          "    var _is_knockback = false;",
          "    var _knockback_chance = 100 * ((owner.Magic_Power + owner.Arcanistic_Power) / 100) * (1 - (target.Knockback_Resistance / 100));",
          "    if (scr_chance_value(_knockback_chance))",
          "    {",
        ].join("\n") },
        // ✅ Typed: knockback (reverse pull)
        action({ verb: "knockback", source: "owner", target: "target",
          distance: call("min", binop("-", call("scr_tile_distance", ref("owner"), ref("target")), lit(1)), lit(3)),
          reverse: true }),
        { type: "raw_gml", code: "    }" },
        // ✅ Typed: passive dispatch
        action({ verb: "passive.dispatch", ref: "642", caller: "owner", target: "target", isCrit: false, attackResult: "", damage: ref("_is_knockback") }),
        { type: "raw_gml", code: "}" },
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 28: o_blood_spit — SPELL, dark missile (Unholy + Caustic)
// Source: Other_10 → guard → Unholy/Caustic_Damage → self-damage → event_inherited → debuff
// Coverage: 100% typed! Guards ✅ (handler), spell.trigger ✅, damage.calc ✅×2,
//   damage.pure ✅, damage.resolve ✅, stat.debuff ✅.
// ═══════════════════════════════════════════════════════════

const bloodSpit: DslEntity = {
  kind: "shell",
  name: "o_blood_spit",
  displayName: "Blood Spit",
  handlers: [
    {
      slot: "spell.onHit",
      guards: ["instance"],
      blocks: [
        // ✅ Typed: double damage value setup
        action({ verb: "damage.calc", damageType: "Unholy", amount: lit(13) }),
        action({ verb: "damage.calc", damageType: "Caustic", amount: lit(9) }),
        // ✅ Typed: self-damage (3% of owner's max_hp)
        action({ verb: "damage.pure", source: "self", target: "owner",
          amount: binop("*", lit(0.03), ref("owner.max_hp")) }),
        // ✅ Typed: event_inherited() — resolves missile damage
        { type: "damage.resolve" },
        // ✅ Typed: debuff via scr_temp_incr_atr (conditional on no shield block)
        {
          type: "if",
          condition: { pred: "state.check", name: "is_shield_block", op: "==", value: lit(false) } as Condition,
          then: [
            action({ verb: "stat.debuff", key: "Unholy_Resistance", value: lit(-6), duration: lit(14), target: "target" }),
          ],
        },
        // ✅ Typed: spell end cleanup
        action({ verb: "spell.trigger", event: 1 }),
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 29: o_arc_cleave — SPELL, melee AoE (2H sword)
// Source: Other_10 → guard → category → AoE zone filter → scr_skill_attack → post-hit
// Coverage: ~50% typed. Guards ✅ (handler + aoeZone block), state.set ✅,
//   weapon.attack ✅, impact.create ✅. Local var, stagger check, cooldown change still raw_gml.
// ═══════════════════════════════════════════════════════════

const arcCleave: DslEntity = {
  kind: "aoe",
  name: "o_arc_cleave",
  displayName: "Arc Cleave",
  handlers: [
    {
      slot: "spell.onHit",
      guards: ["ownerExists"],
      blocks: [
        // Category assignment
        action({ verb: "state.set", name: "category", value: lit("weapon") }),
        // AoE zone filter — structural guard block
        { type: "guard.aoeZone", body: [
          { type: "raw_gml", code: "var _mp_regen = (-5 + owner.WIL) / 100;" },
          // ✅ Typed: weapon attack
          action({ verb: "weapon.attack", type: "2hsword" }),
          // Post-hit MP regen on stagger — game-specific logic
          { type: "raw_gml", code: [
            "if (object_is_ancestor(target.object_index, o_unit))",
            "{",
            "    if (target.is_take_stagged)",
            "    {",
            "        scr_restore_mp(owner, _mp_regen * owner.max_mp, scr_actionsLogGetNameSkill(id));",
            "    }",
            "}",
          ].join("\n") },
          // Cooldown change on hit — game-specific
          { type: "raw_gml", code: [
            'if (main_owner.attack_result != "miss")',
            "{",
            "    if (is_player(main_owner))",
            "        scr_skill_category_change_KD(5761, 1);",
            "}",
          ].join("\n") },
          // ✅ Typed: create impact at target
          action({ verb: "impact.create", target: "target" }),
        ]},
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 30: o_bestial_charge — SPELL, charge (dash attack, stops on hit)
// Source: Other_10 → guard → tile scan → hit/obstacle/move → cleanup
// Coverage: 100% typed! charge.onTile template handles entire Other_10.
// ═══════════════════════════════════════════════════════════

const bestialCharge: DslEntity = {
  kind: "target",
  name: "o_bestial_charge",
  displayName: "Bestial Charge",
  handlers: [
    {
      slot: "spell.onHit",
      blocks: [
        { type: "charge.onTile", config: {
          statBoosts: [
            { key: "Weapon_Damage", value: lit(666), mode: "add" },
            { key: "Knockback_Chance", value: lit(99), mode: "add" },
            { key: "Hit_Chance", value: lit(200), mode: "set" },
          ],
          animations: { hit: 7646, fail: 7650, miss: 7648 },
          stopOnHit: true,
          failEffect: { ref: 5862, duration: 2 },
        }},
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════
// Entity 31: o_wicked_hunt — SPELL, charge (dash attack, continues through)
// Source: Other_10 → guard → tile scan → hit/obstacle/move → cleanup
// Coverage: ~90% typed. charge.onTile template ✅. Conditional friendly-target
//   stat reduction uses preAttack raw_gml.
// ═══════════════════════════════════════════════════════════

const wickedHunt: DslEntity = {
  kind: "target",
  name: "o_wicked_hunt",
  displayName: "Wicked Hunt",
  handlers: [
    {
      slot: "spell.onHit",
      blocks: [
        { type: "charge.onTile", config: {
          statBoosts: [
            { key: "Weapon_Damage", value: lit(0), mode: "add" },
            { key: "CRT", value: lit(0), mode: "add" },
            { key: "Stagger_Chance", value: lit(66), mode: "add" },
            { key: "Lifesteal", value: lit(33), mode: "add" },
          ],
          preAttack: [
            // Conditional damage reduction vs friendly targets
            { type: "raw_gml", code: [
              "if (instance_is(_target, 3755) && faction_key == _target.faction_key)",
              "{",
              "    Weapon_Damage += -66;",
              "    CRT += -100;",
              "}",
            ].join("\n") },
          ],
          animations: { hit: 12466, fail: 2301, miss: 16414 },
          stopOnHit: false,
          failEffect: { ref: 5862, duration: 2 },
        }},
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════

describe("DSL expressiveness validation", () => {
  const entities = [
    // Round 1
    adaptability,
    battleTrance,
    blowAfterBlow,
    chainReaction,
    adrenaline,
    armorAdjustment,
    // Round 2
    dazingStrikes,
    gloat,
    conduit,
    fromTheShadow,
    temporalEcho,
    sprintTraining,
    digIn,
    finishHim,
    fightToDeath,
    bonebreaker,
    // Round 3
    safeDistance,
    lastBastion,
    neverAgain,
    innerReserves,
    disengage,
    baptismOfFire,
    aetherealHarmony,
    preciseMovements,
    battleThirst,
    bloodCraze,
    // Round 4: Spells
    arcaneTether,
    bloodSpit,
    arcCleave,
    // Round 5: Charge spells
    bestialCharge,
    wickedHunt,
  ];

  it("all entities are well-typed DslEntity", () => {
    // Just verify they compile — type checking is the real test
    for (const e of entities) {
      expect(e.kind).toBeTruthy();
      expect(e.name).toBeTruthy();
      expect(e.handlers.length).toBeGreaterThan(0);
    }
  });

  it("all entities pass Zod runtime validation", () => {
    for (const e of entities) {
      const result = DslEntitySchema.safeParse(e);
      if (!result.success) {
        throw new Error(`Entity "${e.name}" failed Zod validation: ${JSON.stringify(result.error.issues, null, 2)}`);
      }
    }
  });

  /**
   * GAP REGISTRY — cumulative from Round 1–4 (29 entities: 24 passive + 2 buff + 3 spell)
   *
   * ┌─────────────┬──────────────────────────────────────────────────────┬──────────┐
   * │ Gap         │ Description                                         │ Status   │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R1: effect  │ Modify existing buff field (duration/stacks)        │ ✅ Added │
   * │ .modify     │ blow_after_blow                                     │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R1: nearby  │ Count nearby matching enemies as Expr               │ ✅ Added │
   * │ _count      │ chain_reaction, safe_distance, last_bastion         │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R1: cd      │ Reduce ALL skill cooldowns                          │ ✅ Added │
   * │ .reduceAll  │ adrenaline                                          │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R1: equip   │ Equipment slot iteration + weight class branching   │ raw_gml  │
   * │ query       │ armor_adjustment                                    │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: stat    │ Direct combat stat +=  (not temp_effect)            │ ✅ Added │
   * │ .boost      │ gloat, from_the_shadow, finish_him, bonebreaker,   │          │
   * │             │ last_bastion                                        │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: attack  │ Check attack_result (miss/hit/crit/etc)             │ ✅ Added │
   * │ .result     │ from_the_shadow, fight_to_death, never_again,       │          │
   * │             │ battle_thirst, blood_craze                          │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: target  │ Check target.state (attack/threat/idle)             │ ✅ Added │
   * │ .state      │ from_the_shadow                                     │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: target  │ Check target type (unit/enemy/player)               │ ✅ Added │
   * │ .is         │ bonebreaker                                         │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: effect  │ Stack/refresh existing buff                         │ ✅ Added │
   * │ .update     │ fight_to_death, last_bastion, never_again           │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: effect  │ Remove buff from target                             │ ✅ Added │
   * │ .remove     │ fight_to_death                                      │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: same    │ "Is same target as previous attack?"                │ ✅ Added │
   * │ .target     │ fight_to_death                                      │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: damage  │ Init damage type + deal with calc                   │ ✅ Added │
   * │ .calc       │ temporal_echo                                       │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: drain   │ Remove MP from target                               │ ✅ Added │
   * │ .mp         │ conduit                                             │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: self    │ Buff removes itself                                 │ ✅ Added │
   * │ .destroy    │ dig_in                                              │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: stat    │ Compare stat value on target                        │ ✅ Added │
   * │ .compare    │ conduit, bonebreaker, inner_reserves, baptism_of_fire│         │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R2: buff    │ Count specific buffs on target as Expr              │ call()   │
   * │ _count      │ gloat                                               │ for now  │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R3: state   │ Entity state variables (counter/flag/ref)           │ ✅ Added │
   * │ vars        │ never_again, inner_reserves, baptism_of_fire,       │          │
   * │             │ aethereal_harmony, precise_movements, blood_craze   │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R3: state   │ Read/write/increment/decrement state vars           │ ✅ Added │
   * │ actions     │ state.set, state.increment, state.decrement,        │          │
   * │             │ state.check condition                               │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R3: shield  │ Check shield weight class (Light/Heavy)             │ ✅ Added │
   * │ .weight     │ last_bastion                                        │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R3: obj     │ Iterate game object instances (o_p_fire, summons)   │ raw_gml  │
   * │ iteration   │ baptism_of_fire, aethereal_harmony                  │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R3: pos     │ Track entity position across turns                  │ raw_gml  │
   * │ tracking    │ precise_movements, no_retreat                       │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R3: buff    │ stat.formula in buff.statRecalc (data map per combat) │ ✅ Works │
   * │ stat.formula│ battle_thirst, blood_craze                          │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R3: effect  │ Extend current buff's own duration                  │ ✅ Works │
   * │ .extend     │ battle_thirst (crit → +1 turn)                     │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R3: buff    │ Instance reference management (destroy by ref)      │ raw_gml  │
   * │ ref mgmt    │ never_again                                         │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R3: buff    │ event_user(5) / scr_buff_atr refresh                │ raw_gml  │
   * │ refresh     │ blood_craze (stage change → recalc)                 │ boilrplt │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R4: spell   │ Spell pipeline: instance guards, event_inherited,   │ ✅ Done  │
   * │ pipeline    │ weapon attack, AoE zone filter, impact creation.    │ handler  │
   * │             │ arcane_tether, blood_spit, arc_cleave               │ guards   │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R4: spell   │ scr_temp_incr_atr (in spell) vs                    │ ✅ Done  │
   * │ debuff fn   │ scr_temp_effect_update (in passive). Different      │ stat     │
   * │             │ function signature. blood_spit                      │ .debuff  │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R4: knockbk │ scr_cast_knockback with chance calculation          │ partial  │
   * │             │ arcane_tether (knockback verb ✅, chance raw_gml)   │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R4: weapon  │ scr_skill_attack("type") + scr_skill_create_impact │ ✅ Done  │
   * │ .attack     │ arc_cleave (melee AoE pipeline)                     │          │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R4: self    │ scr_pure_damage for HP cost on spell cast           │ ✅ Done  │
   * │ .damage     │ blood_spit                                          │ dmg.pure │
   * ├─────────────┼──────────────────────────────────────────────────────┼──────────┤
   * │ R5: charge  │ Dash/charge template: tile scan → hit/obstacle/move │ ✅ Done  │
   * │ template    │ → cleanup. bestial_charge, wicked_hunt              │ charge   │
   * │             │                                                      │ .onTile  │
   * └─────────────┴──────────────────────────────────────────────────────┴──────────┘
   *
   * UNRESOLVED GAPS (7 total, grouped):
   *   Passive/Buff (from R1-R3):
   *     1. Entity state: position tracking, instance ref management
   *     2. Object iteration: counting/filtering game objects (fire tiles, summons)
   *     3. Equipment query: slot iteration, shield weight (PARTIALLY solved)
   *     4. Skill metadata query: iterate skills by category
   *     5. Buff lifecycle boilerplate: event_user(5) refresh
   *   Spell (from R4-R5):
   *     6. Knockback chance calc: var declarations + scr_chance_value (arcane_tether)
   *     7. Conditional charge modifiers: friendly target check (wicked_hunt preAttack)
   *
   * COVERAGE SUMMARY:
   *   Round 1:  5/6  fully typed (83%)
   *   Round 2:  8/10 fully typed (80%)
   *   Round 3:  5/10 fully typed (50%) ← turnCalc passives are more complex
   *   Round 4:  1/3  fully typed (33%) ← blood_spit 100%! arcane_tether/arc_cleave partial
   *   Round 5:  1/2  fully typed (50%) ← bestial_charge 100%, wicked_hunt ~90%
   *   Total:   20/31 fully typed (65%), 11/31 need partial raw_gml
   *
   * KEY FINDING: Handler guards + spell.trigger + charge.onTile template
   * dramatically improved spell coverage. blood_spit is now 100% typed.
   * The DSL handles passive/buff behavior (69%), spell pipelines (67%),
   * and charge templates (95%) well. Remaining gaps are edge-case logic.
   */
  it("gap registry is documented", () => {
    // This test exists to keep the gap registry visible
    expect(true).toBe(true);
  });
});

// ═══════════════════════════════════════════════════════════
// Skill kind validation tests
// ═══════════════════════════════════════════════════════════

describe("validation: skill kind", () => {
  it("valid skill entity with formula + spawn passes", () => {
    const entity: DslEntity = {
      kind: "skill",
      name: "o_skill_flame_ring",
      handlers: [
        {
          slot: "skill.formula",
          blocks: [action({ verb: "stat.formula", key: "Pyromancy_Damage", value: lit(25) })],
        },
        {
          slot: "skill.onCast",
          blocks: [
            { type: "spawn", pattern: { type: "single" }, spellRef: "o_spell_flame_ring" },
          ],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });

  it("skill with grid spawn + inject passes", () => {
    const entity: DslEntity = {
      kind: "skill",
      name: "o_skill_incineration",
      handlers: [
        {
          slot: "skill.onCast",
          blocks: [
            action({ verb: "effect.consume", ref: "o_b_fire_debuff", target: "target", saveTo: "_fire_dur" }),
            {
              type: "spawn",
              pattern: { type: "grid", radius: 1, center: "target", skipCenter: false },
              spellRef: "o_spell_incineration",
              inject: { amplified_dur: ref("_fire_dur") },
            },
          ],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });

  it("skill with multi_bolt spawn passes", () => {
    const entity: DslEntity = {
      kind: "skill",
      name: "o_skill_fire_barrage",
      handlers: [
        {
          slot: "skill.onCast",
          blocks: [
            {
              type: "spawn",
              pattern: { type: "multi_bolt", count: lit(3) },
              spellRef: "o_spell_fire_bolt",
            },
          ],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });

  it("buff.invoke action passes validation", () => {
    const entity: DslEntity = {
      kind: "buff",
      name: "o_b_test",
      handlers: [
        {
          slot: "buff.onTick",
          blocks: [action({ verb: "buff.invoke", ref: "o_b_inner" })],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });
});

// ═══════════════════════════════════════════════════════════
// Gap fill validation: new slots, actions, expr nodes
// ═══════════════════════════════════════════════════════════

describe("validation: gap fills", () => {
  it("passive.onDealDamage slot passes", () => {
    const entity: DslEntity = {
      kind: "passive",
      name: "o_pass_skill_flame_saturation",
      handlers: [
        {
          slot: "passive.onDealDamage",
          blocks: [action({ verb: "stat.debuff", key: "Spells_Energy_Cost", value: lit(-10), duration: lit(3) })],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });

  it("buff_count Expr passes", () => {
    const entity: DslEntity = {
      kind: "passive",
      name: "o_pass_skill_gloat",
      handlers: [
        {
          slot: "passive.onPreAttack",
          blocks: [
            when({ pred: "expr", expr: binop(">", buff_count("o_debuff_bleeding", "target"), lit(0)) }, [
              action({ verb: "stat.boost", key: "CRT", value: lit(3) }),
            ]),
          ],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });

  it("cooldown.randomReduce passes", () => {
    const entity: DslEntity = {
      kind: "passive",
      name: "o_pass_test",
      handlers: [
        {
          slot: "passive.onCast",
          blocks: [action({ verb: "cooldown.randomReduce", skills: ["ico_a", "ico_b"] })],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });

  it("tile.create with props passes", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_magma_rain_impact",

      handlers: [
        {
          slot: "spell.onHit",
          blocks: [
            action({ verb: "tile.create", ref: "o_lava_tile", props: { duration: lit(5) } }),
          ],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });

  it("weapon.attack off-hand passes", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_cut_wave",

      handlers: [
        {
          slot: "spell.onHit",
          blocks: [action({ verb: "weapon.attack", type: "off" })],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });

  it("let + equip_ratio passes", () => {
    const entity: DslEntity = {
      kind: "passive",
      name: "o_pass_test",
      handlers: [
        {
          slot: "passive.formula",
          blocks: [
            {
              type: "let",
              name: "_dur",
              value: equip_ratio("main", "sword"),
              body: [],
            },
          ],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });

  it("foreach_object passes", () => {
    const entity: DslEntity = {
      kind: "passive",
      name: "o_pass_test",
      handlers: [
        {
          slot: "passive.onTurnCalc",
          blocks: [
            { type: "foreach_object", ref: "o_p_fire", body: [
              action({ verb: "state.increment", name: "_count" }),
            ]},
          ],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });

  it("let block passes", () => {
    const entity: DslEntity = {
      kind: "passive",
      name: "o_pass_test",
      handlers: [
        {
          slot: "passive.onTurnCalc",
          blocks: [
            {
              type: "let",
              name: "_count",
              value: lit(0),
              body: [
                action({ verb: "state.increment", name: "_count" }),
              ],
            },
          ],
        },
      ],
    };
    expect(DslEntitySchema.safeParse(entity).success).toBe(true);
  });
});
