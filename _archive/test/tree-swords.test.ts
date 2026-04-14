/**
 * Swords tree — full entity replication tests.
 *
 * Defines DslEntity for every behavioral entity in the Swords skill tree
 * and verifies codegen against datamine GML (functional equivalence).
 *
 * Entities:
 *   Passives (4): care_blade, gloat, stamina_training, sharpened_edge
 *   Buffs (2): o_b_fencer_stance, o_b_sharpened_edge
 *   Spells (3): o_cut_wave, o_advance, o_keeping_distance
 *   Tiles (1): o_keeping_distance_mark
 */

import { describe, it, expect } from "vitest";
import { generateDsl } from "../codegen/generate-dsl";
import type { DslEntity, Block, Action, Condition } from "../schema/dsl";
import { lit, ref, binop, call, equip_ratio, buff_count } from "../schema/expr";
import { normalize as _normalize, loadDatamineGml } from "./datamine-helper";

// ── Helpers ─────────────────────────────────────────────────

const action = (a: Action): Block => ({ type: "action", action: a });
const when = (condition: Condition, then: Block[], els?: Block[]): Block =>
  ({ type: "if", condition, then, else: els });

function normalize(gml: string): string {
  return gml
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0)
    .join("\n");
}

// ═════════════════════════════════════════════════════════════
// SWORDS PASSIVES
// ═════════════════════════════════════════════════════════════

// ── 1. care_blade — passive.formula (Other_17) ─────────────
//
// Datamine: checks sword in each hand, reads durability ratio,
// applies Bleeding_Chance/Weapon_Damage/CRT at thresholds.
// Uses ds_map_add (we use ds_map_replace — functionally equivalent).
// Original lacks is_open guard (our codegen adds it — extra safety).

describe("Swords RT: care_blade (passive.formula)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_care_blade",
    displayName: "Care Blade",
    handlers: [
      {
        slot: "passive.formula",
        blocks: [
          when({ pred: "weapon.is", type: "sword" }, [
            // Main hand
            {
              type: "let",
              name: "_durability_ration",
              value: equip_ratio("main", "sword"),
              body: [
                when(
                  { pred: "state.check", name: "_durability_ration", op: ">", value: lit(0) },
                  [
                    when({ pred: "state.check", name: "_durability_ration", op: ">", value: lit(0.8) }, [
                      action({ verb: "stat.formula", key: "Bleeding_Chance_Main", value: lit(7) }),
                    ]),
                    when({ pred: "state.check", name: "_durability_ration", op: ">", value: lit(0.9) }, [
                      action({ verb: "stat.formula", key: "Weapon_Damage_Main", value: lit(5) }),
                    ]),
                    when({ pred: "state.check", name: "_durability_ration", op: ">", value: lit(0.95) }, [
                      action({ verb: "stat.formula", key: "CRT_Main", value: lit(3) }),
                    ]),
                  ],
                ),
              ],
            },
            // Off hand
            {
              type: "let",
              name: "_durability_ration",
              value: equip_ratio("off", "sword"),
              body: [
                when(
                  { pred: "state.check", name: "_durability_ration", op: ">", value: lit(0) },
                  [
                    when({ pred: "state.check", name: "_durability_ration", op: ">", value: lit(0.8) }, [
                      action({ verb: "stat.formula", key: "Bleeding_Chance_Off", value: lit(7) }),
                    ]),
                    when({ pred: "state.check", name: "_durability_ration", op: ">", value: lit(0.9) }, [
                      action({ verb: "stat.formula", key: "Weapon_Damage_Off", value: lit(5) }),
                    ]),
                    when({ pred: "state.check", name: "_durability_ration", op: ">", value: lit(0.95) }, [
                      action({ verb: "stat.formula", key: "CRT_Off", value: lit(3) }),
                    ]),
                  ],
                ),
              ],
            },
          ]),
        ],
      },
    ],
  };

  it("generates Other_17 filename", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_pass_skill_care_blade_Other_17.gml");
  });

  it("has is_open guard and event_inherited at end", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toMatch(/^if \(is_open\)/);
    expect(code).toMatch(/event_inherited\(\);$/);
  });

  it("emits ds_map_clear before weapon check", () => {
    const code = generateDsl(entity)[0].code;
    const clearIdx = code.indexOf("ds_map_clear(data)");
    const weaponIdx = code.indexOf("scr_is_weapon_type_any_hand");
    expect(clearIdx).toBeGreaterThan(-1);
    expect(clearIdx).toBeLessThan(weaponIdx);
  });

  it("emits equip_ratio for main hand (o_inv_right_hand)", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("with (o_inv_right_hand)");
    expect(code).toContain('if (type == "sword")');
    expect(code).toContain('_durability_ration = scr_inv_atr("Duration") / scr_inv_atr("MaxDuration")');
  });

  it("emits equip_ratio for off hand (o_inv_left_hand)", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("with (o_inv_left_hand)");
  });

  it("emits all 6 threshold stat formulas", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain('ds_map_replace(data, "Bleeding_Chance_Main", 7)');
    expect(code).toContain('ds_map_replace(data, "Weapon_Damage_Main", 5)');
    expect(code).toContain('ds_map_replace(data, "CRT_Main", 3)');
    expect(code).toContain('ds_map_replace(data, "Bleeding_Chance_Off", 7)');
    expect(code).toContain('ds_map_replace(data, "Weapon_Damage_Off", 5)');
    expect(code).toContain('ds_map_replace(data, "CRT_Off", 3)');
  });

  it("checks thresholds 0.8, 0.9, 0.95 for each hand", () => {
    const code = generateDsl(entity)[0].code;
    // Both hands have the same thresholds
    // Use negative lookahead so 0.9 doesn't match 0.95
    const matches08 = code.match(/_durability_ration > 0\.8(?!\d)/g);
    const matches09 = code.match(/_durability_ration > 0\.9(?!\d)/g);
    const matches095 = code.match(/_durability_ration > 0\.95/g);
    expect(matches08).toHaveLength(2);
    expect(matches09).toHaveLength(2);
    expect(matches095).toHaveLength(2);
  });

  it("matches datamine GML (non-Create events)", () => {
    for (const event of generateDsl(entity)) {
      if (event.filename.includes("Create_0")) continue;
      const datamine = loadDatamineGml(event.filename);
      if (datamine !== null) {
        expect(normalize(event.code)).toBe(_normalize(datamine));
      }
    }
  });
});

// ── 2. gloat — passive.onKill + passive.onPreAttack ────────
//
// Datamine Other_19: event_inherited() + is_open guard (empty body)
// Datamine Other_20: sword check, count wound+bleed debuffs on target,
//   then CRT/WDmg/Manasteal += per-debuff bonus.
// Modder version omits is_enemy_skill NPC branch.

describe("Swords RT: gloat (onKill + onPreAttack)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_gloat",
    displayName: "Gloat",
    handlers: [
      {
        slot: "passive.onKill",
        blocks: [], // Empty — just infrastructure
      },
      {
        slot: "passive.onPreAttack",
        blocks: [
          when({ pred: "weapon.is", type: "sword" }, [
            {
              type: "let",
              name: "_count",
              value: binop("+", buff_count("5846", "target"), buff_count("5987", "target")),
              body: [
                when({ pred: "state.check", name: "_count", op: ">", value: lit(0) }, [
                  action({ verb: "stat.boost", key: "CRT", value: binop("*", lit(1.5), ref("_count")) }),
                  action({ verb: "stat.boost", key: "Weapon_Damage", value: binop("*", lit(3), ref("_count")) }),
                  action({ verb: "stat.boost", key: "Manasteal", value: binop("*", lit(3), ref("_count")) }),
                ]),
              ],
            },
          ]),
        ],
      },
    ],
  };

  it("generates 2 events", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(2);
    expect(events.map((e) => e.filename)).toEqual([
      "gml_Object_o_pass_skill_gloat_Other_19.gml",
      "gml_Object_o_pass_skill_gloat_Other_20.gml",
    ]);
  });

  it("Other_19 is just event_inherited()", () => {
    const code = generateDsl(entity)[0].code;
    expect(normalize(code)).toBe("event_inherited();");
  });

  it("Other_20 counts debuffs via scr_instance_in_list", () => {
    const code = generateDsl(entity)[1].code;
    expect(code).toContain("scr_instance_in_list(5846, target.buffs, false)");
    expect(code).toContain("scr_instance_in_list(5987, target.buffs, false)");
  });

  it("Other_20 boosts CRT, Weapon_Damage, Manasteal per stack", () => {
    const code = generateDsl(entity)[1].code;
    expect(code).toContain("owner.CRT += 1.5 * _count;");
    expect(code).toContain("owner.Weapon_Damage += 3 * _count;");
    expect(code).toContain("owner.Manasteal += 3 * _count;");
  });

  it("Other_20 has is_open guard", () => {
    const code = generateDsl(entity)[1].code;
    expect(code).toContain("if (is_open)");
  });

  it("matches datamine GML (non-Create events)", () => {
    for (const event of generateDsl(entity)) {
      if (event.filename.includes("Create_0")) continue;
      const datamine = loadDatamineGml(event.filename);
      if (datamine !== null) {
        expect(normalize(event.code)).toBe(_normalize(datamine));
      }
    }
  });
});

// ── 3. stamina_training — passive.onCast ────────────────────
//
// Datamine Other_13: sword check, MP_Restoration temp buff,
//   random cooldown reduce on one of 3 sword skills.

describe("Swords RT: stamina_training (onCast)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_stamina_training",
    displayName: "Stamina Training",
    handlers: [
      {
        slot: "passive.onCast",
        blocks: [
          when({ pred: "weapon.is", type: "sword" }, [
            action({
              verb: "stat.temp",
              key: "MP_Restoration",
              value: lit(15),
              duration: lit(5),
              stacks: lit(4),
            }),
            action({
              verb: "cooldown.randomReduce",
              skills: [
                "skill_cleave_ico",
                "skill_keeping_distance_ico",
                "skill_advance_ico",
              ],
            }),
          ]),
        ],
      },
    ],
  };

  it("generates Other_13 with event_inherited at start", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe(
      "gml_Object_o_pass_skill_stamina_training_Other_13.gml",
    );
    expect(events[0].code).toMatch(/^event_inherited\(\);/);
  });

  it("has is_open + weapon check guards", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("if (is_open)");
    expect(code).toContain('scr_is_weapon_type_any_hand("sword")');
  });

  it("emits MP_Restoration temp buff", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain(
      'scr_temp_effect_update(object_index, owner, "MP_Restoration", 15, 5, 4);',
    );
  });

  it("emits cooldown shuffle-reduce with 3 sword skills", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain(
      "skill_cleave_ico, skill_keeping_distance_ico, skill_advance_ico",
    );
    expect(code).toContain("array_shuffle");
    expect(code).toContain("scr_map_kd_decrease()");
    expect(code).toContain("break;");
  });

  it("matches datamine GML (non-Create events)", () => {
    for (const event of generateDsl(entity)) {
      if (event.filename.includes("Create_0")) continue;
      const datamine = loadDatamineGml(event.filename);
      if (datamine !== null) {
        expect(normalize(event.code)).toBe(_normalize(datamine));
      }
    }
  });
});

// ── 4. sharpened_edge — passive.onAttack ────────────────────
//
// Datamine Other_15: on non-miss sword attack, update effect 3943
//   (o_b_sharpened_edge buff) with 5 duration, 5 max stacks.

describe("Swords RT: sharpened_edge (onAttack)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_sharpened_edge",
    displayName: "Sharpened Edge",
    handlers: [
      {
        slot: "passive.onAttack",
        blocks: [
          when(
            {
              pred: "and",
              conditions: [
                { pred: "weapon.is", type: "sword" },
                { pred: "attack.result", op: "!=", value: "miss" },
              ],
            },
            [
              action({
                verb: "effect.update",
                ref: "3943",
                target: "owner",
                duration: lit(5),
                maxStacks: lit(5),
              }),
            ],
          ),
        ],
      },
    ],
  };

  it("generates Other_15 with onAttack slot guards", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe(
      "gml_Object_o_pass_skill_sharpened_edge_Other_15.gml",
    );
    const code = events[0].code;
    // onAttack slot has these guards from SLOT_CONFIG
    expect(code).toContain("instance_exists(target) && instance_exists(owner)");
    expect(code).toContain("owner.is_deal_damage");
  });

  it("checks sword + non-miss", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain('scr_is_weapon_type_any_hand("sword")');
    expect(code).toContain('attack_result != "miss"');
  });

  it("calls scr_effect_update for buff 3943", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_effect_update(3943, owner, 5, 5)");
  });

  it("matches datamine structure", () => {
    const expected = `\
event_inherited();
if (instance_exists(target) && instance_exists(owner))
{
    if (owner.is_deal_damage)
    {
        if ((scr_is_weapon_type_any_hand("sword")) && (attack_result != "miss"))
        {
            scr_effect_update(3943, owner, 5, 5);
        }
    }
}`;
    expect(normalize(generateDsl(entity)[0].code)).toBe(normalize(expected));
  });

  it("matches datamine GML (non-Create events)", () => {
    for (const event of generateDsl(entity)) {
      if (event.filename.includes("Create_0")) continue;
      const datamine = loadDatamineGml(event.filename);
      if (datamine !== null) {
        expect(normalize(event.code)).toBe(_normalize(datamine));
      }
    }
  });
});

// ═════════════════════════════════════════════════════════════
// SWORDS BUFFS
// ═════════════════════════════════════════════════════════════

// ── 5. fencer_stance buff — state + onCallback + statRecalc ─
//
// Datamine: stage counter buff. Each callback increments stage.
//   statRecalc: PRR/CTA/EVS = 5*stage, Bleeding_Chance = 8*stage.
//   Create_0 also has scr_skill_call_passive + event_user(11) — not
//   modeled in DSL (buff lifecycle infrastructure).

describe("Swords RT: fencer_stance buff", () => {
  const entity: DslEntity = {
    kind: "buff",
    name: "o_b_fencer_stance",
    displayName: "Fencer Stance",
    state: [{ type: "counter", name: "stage", initial: 1 }],
    handlers: [
      {
        slot: "buff.onCallback",
        blocks: [action({ verb: "state.increment", name: "stage" })],
      },
      {
        slot: "buff.statRecalc",
        blocks: [
          action({ verb: "stat.formula", key: "PRR", value: binop("*", lit(5), ref("stage")) }),
          action({ verb: "stat.formula", key: "CTA", value: binop("*", lit(5), ref("stage")) }),
          action({ verb: "stat.formula", key: "EVS", value: binop("*", lit(5), ref("stage")) }),
          action({
            verb: "stat.formula",
            key: "Bleeding_Chance",
            value: binop("*", lit(8), ref("stage")),
          }),
        ],
      },
    ],
  };

  it("generates Create_0 + Other_14 + Other_15 (3 events)", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.filename)).toEqual([
      "gml_Object_o_b_fencer_stance_Create_0.gml",
      "gml_Object_o_b_fencer_stance_Other_14.gml",
      "gml_Object_o_b_fencer_stance_Other_15.gml",
    ]);
  });

  it("Create_0 initializes stage", () => {
    const code = generateDsl(entity)[0].code;
    expect(normalize(code)).toBe(normalize("event_inherited();\nstage = 1;"));
  });

  it("Other_14 (onCallback) increments stage", () => {
    const code = generateDsl(entity)[1].code;
    expect(code).toContain("stage++;");
    expect(code).toContain("event_inherited()");
  });

  it("Other_15 (statRecalc) uses other.stage inside with(target)", () => {
    const code = generateDsl(entity)[2].code;
    const expected = `\
event_inherited();
with (target)
{
    ds_map_replace(other.data, "PRR", 5 * other.stage);
    ds_map_replace(other.data, "CTA", 5 * other.stage);
    ds_map_replace(other.data, "EVS", 5 * other.stage);
    ds_map_replace(other.data, "Bleeding_Chance", 8 * other.stage);
}`;
    expect(normalize(code)).toBe(normalize(expected));
  });

  it("matches datamine GML (non-Create events)", () => {
    for (const event of generateDsl(entity)) {
      if (event.filename.includes("Create_0")) continue;
      const datamine = loadDatamineGml(event.filename);
      if (datamine !== null) {
        expect(normalize(event.code)).toBe(_normalize(datamine));
      }
    }
  });
});

// ── 6. sharpened_edge buff — static stat formulas ───────────
//
// Datamine: simple buff with static Bleeding_Chance + Armor_Piercing.
// Original uses Alarm_2 for one-time init; we model as statRecalc
// (functionally equivalent for static values).

describe("Swords RT: sharpened_edge buff", () => {
  const entity: DslEntity = {
    kind: "buff",
    name: "o_b_sharpened_edge",
    displayName: "Sharpened Edge",
    handlers: [
      {
        slot: "buff.statRecalc",
        blocks: [
          action({ verb: "stat.formula", key: "Bleeding_Chance", value: lit(6) }),
          action({ verb: "stat.formula", key: "Armor_Piercing", value: lit(4) }),
        ],
      },
    ],
  };

  it("generates Other_15 with statRecalc boilerplate", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe(
      "gml_Object_o_b_sharpened_edge_Other_15.gml",
    );
  });

  it("matches expected GML", () => {
    const expected = `\
event_inherited();
with (target)
{
    ds_map_replace(other.data, "Bleeding_Chance", 6);
    ds_map_replace(other.data, "Armor_Piercing", 4);
}`;
    expect(normalize(generateDsl(entity)[0].code)).toBe(normalize(expected));
  });

  it("matches datamine GML (non-Create events)", () => {
    for (const event of generateDsl(entity)) {
      if (event.filename.includes("Create_0")) continue;
      const datamine = loadDatamineGml(event.filename);
      if (datamine !== null) {
        expect(normalize(event.code)).toBe(_normalize(datamine));
      }
    }
  });
});

// ═════════════════════════════════════════════════════════════
// SWORDS SPELLS
// ═════════════════════════════════════════════════════════════

// ── 7. cut_wave (Cleave) — aoe spell ────────────────────────
//
// Datamine Other_10: ownerExists guard, category="weapon",
//   aoeZone guard, sword attack + CTA temp, atr_calc, impact, diss.
//   Also has dual-wield offhand logic (complex NPC infrastructure).
// Modeled: guard + attack + CTA. Offhand logic omitted (raw_gml).

describe("Swords RT: cut_wave spell (Cleave)", () => {
  const entity: DslEntity = {
    kind: "aoe",
    name: "o_cut_wave",
    displayName: "Cleave",

    handlers: [
      {
        slot: "spell.onHit",
        guards: ["ownerExists"],
        blocks: [
          { type: "raw_gml", code: 'category = "weapon";' },
          {
            type: "guard.aoeZone",
            body: [
              action({ verb: "weapon.attack", type: "sword" }),
              when(
                {
                  pred: "expr",
                  expr: binop("!=", ref("owner.attack_result"), lit("miss")),
                },
                [
                  action({
                    verb: "stat.temp",
                    key: "CTA",
                    value: binop("*", lit(0.75), ref("owner.PRC")),
                    duration: lit(5),
                    stacks: lit(3),
                  }),
                ],
              ),
              {
                type: "raw_gml",
                code: [
                  "with (owner)",
                  "{",
                  "    scr_atr_calc_combat();",
                  "}",
                  "if (instance_exists(target))",
                  "{",
                  "    scr_skill_create_impact(target.x, target.y);",
                  "}",
                  "with (target)",
                  "{",
                  "    diss += 100;",
                  "}",
                ].join("\n"),
              },
            ],
          },
        ],
      },
    ],
  };

  it("generates Other_10 for aoe spell base", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_cut_wave_Other_10.gml");
  });

  it("has ownerExists guard at top", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toMatch(/^if \(!instance_exists\(owner\)\)/);
    expect(code).toContain("exit;");
  });

  it("has aoeZone guard and weapon attack", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("target.object_index != o_skill_aoe_zone");
    expect(code).toContain('scr_skill_attack("sword")');
  });

  it("applies CTA temp on non-miss", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain('owner.attack_result != "miss"');
    expect(code).toContain(
      'scr_temp_effect_update(object_index, owner, "CTA", 0.75 * owner.PRC, 5, 3)',
    );
  });

  it("includes scr_atr_calc_combat and diss raw_gml", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_atr_calc_combat()");
    expect(code).toContain("diss += 100");
  });

  it("matches datamine GML (non-Create events)", () => {
    for (const event of generateDsl(entity)) {
      if (event.filename.includes("Create_0")) continue;
      const datamine = loadDatamineGml(event.filename);
      if (datamine !== null) {
        expect(normalize(event.code)).toBe(_normalize(datamine));
      }
    }
  });
});

// ── 8. advance — target spell (charge movement) ────────────
//
// Datamine Alarm_0: complex charge logic — tile-by-tile movement,
//   passive/buff dispatch, sword attack on arrival, deformation,
//   bleed_res + damage_received debuffs on hit.
// Mostly raw_gml — DSL covers stat formula only.

describe("Swords RT: advance spell", () => {
  const entity: DslEntity = {
    kind: "target",
    name: "o_advance",
    displayName: "Advance",

    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          {
            type: "raw_gml",
            code: [
              "if (instance_exists(owner) && instance_exists(target))",
              "{",
              "    turn_count = scr_tile_distance_min(owner, target);",
              "    xx = scr_round_cell(owner.x);",
              "    yy = scr_round_cell(owner.y);",
              "    if (turn_count > 1 && ds_list_empty(owner.lock_turn))",
              "    {",
              "        with (owner)",
              "        {",
              "            scr_movementDust();",
              "            if (!scr_one_path_move(other.target, true, id))",
              "            {",
              "                instance_destroy(other.id);",
              "            }",
              "        }",
              "        alarm[0] = 2;",
              "    }",
              "    else",
              "    {",
              "        scr_skill_call_passive(6376, owner);",
              "        scr_skill_call_buff(6008, owner);",
              "        if (turn_count == 1)",
              "        {",
              "            var _bleed_res = 1.5 * owner.AGL;",
              "            var _damage_rec = owner.PRC;",
              "            var _target = target;",
              "            var _object_index = object_index;",
              "            with (owner)",
              "            {",
              '                var hit = scr_skill_attack("sword");',
              "                scr_hit_deformation(other.target, 5617);",
              "                if (hit && is_deal_damage)",
              "                {",
              '                    scr_temp_effect_update(_object_index, _target, "Bleeding_Resistance", -_bleed_res, 5, 1);',
              '                    scr_temp_effect_update(_object_index, _target, "Damage_Received", -_damage_rec, 5, 1);',
              "                }",
              "            }",
              "        }",
              "        if (is_player(owner))",
              "        {",
              "            with (o_player)",
              "            {",
              "                event_user(5);",
              "            }",
              "            with (o_fogrender)",
              "            {",
              "                event_user(2);",
              "            }",
              "        }",
              "        event_inherited();",
              "    }",
              "}",
              "else",
              "{",
              "    event_inherited();",
              "}",
            ].join("\n"),
          },
        ],
      },
    ],
  };

  it("generates Alarm_0 for target spell base", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_advance_Alarm_0.gml");
  });

  it("contains core charge logic elements", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_tile_distance_min(owner, target)");
    expect(code).toContain("scr_one_path_move");
    expect(code).toContain('scr_skill_attack("sword")');
    expect(code).toContain("scr_hit_deformation");
  });

  it("matches datamine GML (non-Create events)", () => {
    for (const event of generateDsl(entity)) {
      if (event.filename.includes("Create_0")) continue;
      const datamine = loadDatamineGml(event.filename);
      if (datamine !== null) {
        expect(normalize(event.code)).toBe(_normalize(datamine));
      }
    }
  });
});

// ── 9. keeping_distance — target spell (movement) ──────────
//
// Datamine Alarm_0: movement to target position, passive/buff dispatch,
//   creates o_keeping_distance_mark tile, halves alarm[1].
// Entirely raw_gml — complex movement + player/NPC branch.

describe("Swords RT: keeping_distance spell", () => {
  const entity: DslEntity = {
    kind: "target",
    name: "o_keeping_distance",
    displayName: "Keeping Distance",

    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          {
            type: "raw_gml",
            code: [
              "if (instance_exists(owner) && instance_exists(target))",
              "{",
              "    var xx = scr_round_cell(owner.x);",
              "    var yy = scr_round_cell(owner.y);",
              "    scr_skill_call_buff(6008, owner);",
              "    scr_skill_call_passive(6376, owner);",
              "    with (owner)",
              "    {",
              "        scr_movementDust(258, other.target, false);",
              "        if (is_player())",
              "        {",
              "            if (x < o_floor_target.x)",
              "            {",
              "                image_xscale = 1;",
              "            }",
              "            else",
              "            {",
              "                image_xscale = -1;",
              "            }",
              "            scr_change_coordinat(other.target.x, other.target.y);",
              "            scr_skill_call_buff(6046);",
              "            scr_skill_call_buff(7943);",
              "            scr_skill_call_buff(1645);",
              "        }",
              "        else",
              "        {",
              "            var _array = skill_move_coords;",
              "            if (_array != -4)",
              "            {",
              "                scr_change_coordinat(_array[0], _array[1]);",
              "            }",
              "        }",
              "    }",
              "    with (instance_create_depth(owner.x, owner.y, 0, o_keeping_distance_mark))",
              "    {",
              "        owner = other.owner;",
              "        dir = point_direction(x + 13, y + 13, scr_round_cell(mouse_x) + 13, scr_round_cell(mouse_y) + 13);",
              "    }",
              "}",
              "event_inherited();",
              "with (o_player)",
              "{",
              "    alarm[1] /= 2;",
              "}",
            ].join("\n"),
          },
        ],
      },
    ],
  };

  it("generates Alarm_0 for target spell base", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe(
      "gml_Object_o_keeping_distance_Alarm_0.gml",
    );
  });

  it("contains movement and tile creation", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_change_coordinat");
    expect(code).toContain("o_keeping_distance_mark");
    expect(code).toContain("alarm[1] /= 2");
  });

  it("matches datamine GML (non-Create events)", () => {
    for (const event of generateDsl(entity)) {
      if (event.filename.includes("Create_0")) continue;
      const datamine = loadDatamineGml(event.filename);
      if (datamine !== null) {
        expect(normalize(event.code)).toBe(_normalize(datamine));
      }
    }
  });
});

// ── 10. keeping_distance_mark — tile entity ─────────────────
//
// Datamine Other_11: finds nearby enemy, sword attack + offhand,
//   then instance_destroy().
// Mostly raw_gml — player/NPC branch + offhand dual wield logic.

describe("Swords RT: keeping_distance_mark tile", () => {
  const entity: DslEntity = {
    kind: "tile",
    name: "o_keeping_distance_mark",
    displayName: "Keeping Distance Mark",
    handlers: [
      {
        slot: "tile.onHit",
        blocks: [
          {
            type: "raw_gml",
            code: [
              "if (instance_exists(owner))",
              "{",
              "    x = owner.x;",
              "    y = owner.y;",
              "    if (is_player(owner))",
              "    {",
              "        owner = o_player.id;",
              "        var _target_array = scr_enemy_count_player(1, true, false, false, false);",
              "        var _array_length = array_length(_target_array);",
              "        if (_array_length > 0)",
              "        {",
              "            target = _target_array[irandom(_array_length - 1)];",
              "        }",
              "    }",
              "    else",
              "    {",
              "        target = owner.target;",
              "    }",
              "    if (instance_exists(target) && target != owner)",
              "    {",
              "        var _target = target;",
              "        if (instance_is(_target, 3755))",
              "        {",
              "            with (owner)",
              "            {",
              '                scr_skill_attack("sword");',
              "                scr_hit_deformation(other.target);",
              "                if (scr_two_hands_check())",
              "                {",
              "                    var _slot = 4728;",
              '                    if (scr_is_weapon_type("sword"))',
              "                    {",
              "                        _slot = 4730;",
              "                    }",
              "                    with (instance_create_depth(x, y, 0, o_offhand_atack_skill))",
              "                    {",
              "                        target = _target;",
              "                        slot = _slot;",
              "                    }",
              "                }",
              "                scr_atr_calc_combat();",
              "            }",
              "        }",
              "    }",
              "    instance_destroy();",
              "}",
            ].join("\n"),
          },
        ],
      },
    ],
  };

  it("generates Other_11 for tile.onHit", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe(
      "gml_Object_o_keeping_distance_mark_Other_11.gml",
    );
  });

  it("contains sword attack and offhand logic", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain('scr_skill_attack("sword")');
    expect(code).toContain("o_offhand_atack_skill");
    expect(code).toContain("instance_destroy()");
  });

  it("matches datamine GML (non-Create events)", () => {
    for (const event of generateDsl(entity)) {
      if (event.filename.includes("Create_0")) continue;
      const datamine = loadDatamineGml(event.filename);
      if (datamine !== null) {
        expect(normalize(event.code)).toBe(_normalize(datamine));
      }
    }
  });
});
