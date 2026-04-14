/**
 * DSL codegen tests — verify generateDsl() output matches datamine GML.
 *
 * Each test hand-writes a DslEntity and compares the generated GML
 * against the known datamine original (functional equivalence, not
 * necessarily byte-for-byte identical formatting).
 */

import { describe, it, expect } from "vitest";
import { generateDsl } from "../codegen/generate-dsl";
import type { DslEntity, Block, Action, Condition } from "../schema/dsl";
import { lit, ref, binop, call, equip_ratio } from "../schema/expr";
import type { Expr } from "../schema/expr";
import { buff_count } from "../schema/expr";

// ── Helpers ─────────────────────────────────────────────────

const action = (a: Action): Block => ({ type: "action", action: a });
const when = (condition: Condition, then: Block[], els?: Block[]): Block =>
  ({ type: "if", condition, then, else: els });

/** Normalize GML for comparison: trim lines, remove blank lines, collapse whitespace */
function normalize(gml: string): string {
  return gml
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0)
    .join("\n");
}

// ═══════════════════════════════════════════════════════════
// 1. adaptability — formula-only passive (simplest case)
//
// Datamine Other_17:
//   if (is_open)
//   {
//       ds_map_replace(data, "max_hp", 10);
//   }
//   event_inherited();
// ═══════════════════════════════════════════════════════════

describe("generateDsl: adaptability", () => {
  const entity: DslEntity = {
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

  it("generates correct Other_17 filename", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe(
      "gml_Object_o_pass_skill_adaptability_Other_17.gml",
    );
  });

  it("matches datamine GML for Other_17", () => {
    const events = generateDsl(entity);
    const expected = `\
if (is_open)
{
    ds_map_clear(data);
    ds_map_replace(data, "max_hp", 10);
}
event_inherited();`;

    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// 2. Multi-formula passive — multiple stat.formula in one handler
// ═══════════════════════════════════════════════════════════

describe("generateDsl: multi-formula passive", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_test_multi",
    handlers: [
      {
        slot: "passive.formula",
        blocks: [
          action({ verb: "stat.formula", key: "Weapon_Damage", value: binop("+", lit(5), binop("*", lit(2), ref("owner.STR"))) }),
          action({ verb: "stat.formula", key: "CRT", value: lit(3) }),
        ],
      },
    ],
  };

  it("emits multiple ds_map_replace inside is_open guard", () => {
    const events = generateDsl(entity);
    const expected = `\
if (is_open)
{
    ds_map_clear(data);
    ds_map_replace(data, "Weapon_Damage", 5 + 2 * owner.STR);
    ds_map_replace(data, "CRT", 3);
}
event_inherited();`;

    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// 3. battle_trance — weapon guard + enemy count + stat.temp
//
// Datamine Other_14:
//   event_inherited();
//   if (is_open)
//   {
//       if (is_enemy_skill || scr_is_weapon_type_any_hand("2hStaff"))
//       {
//           scr_temp_effect_update(object_index, owner, "Damage_Received", -3, 10, 5);
//           scr_temp_effect_update(object_index, owner, "Miscast_Chance", -3, 10, 5);
//       }
//   }
// ═══════════════════════════════════════════════════════════

describe("generateDsl: battle_trance Other_14 (onDefend)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_battle_trance",
    displayName: "Battle Trance",
    handlers: [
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

  it("matches datamine GML structure for Other_14", () => {
    const events = generateDsl(entity);
    // Our output won't have `is_enemy_skill ||` (that's NPC boilerplate)
    // but will have the weapon check and stat.temp calls
    const expected = `\
event_inherited();
if (is_open)
{
    if (scr_is_weapon_type_any_hand("2hStaff"))
    {
        scr_temp_effect_update(object_index, owner, "Damage_Received", -3, 10, 5);
        scr_temp_effect_update(object_index, owner, "Miscast_Chance", -3, 10, 5);
    }
}`;

    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// 4. battle_trance Other_13 — nearby.enemyCount (with owner context)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: battle_trance Other_13 (onCast, nearby.enemyCount)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_battle_trance",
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
    ],
  };

  it("emits with(owner) + enemy count pattern", () => {
    const events = generateDsl(entity);
    const code = events[0].code;

    // Should contain with (owner) for enemy count context
    expect(code).toContain("with (owner)");
    expect(code).toContain("scr_enemy_count_player(VSN)");
    expect(code).toContain("scr_enemy_count_around(VSN)");
    expect(code).toContain('scr_temp_effect_update(object_index, owner, "Weapon_Damage", 8, 10, 5)');
    expect(code).toContain('scr_temp_effect_update(object_index, owner, "CRT", 3, 10, 5)');
  });
});

// ═══════════════════════════════════════════════════════════
// 5. if/else block — blow_after_blow (has.buff + effect.apply/modify)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: if/else (effect.apply vs effect.modify)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_blow_after_blow",
    handlers: [
      {
        slot: "passive.onCast",
        blocks: [
          when({ pred: "weapon.is", type: "2hmace" }, [
            when(
              { pred: "not", condition: { pred: "has.buff", ref: "o_b_swing", target: "owner" } },
              [action({ verb: "effect.apply", ref: "o_b_swing", duration: lit(1), target: "owner" })],
              [action({ verb: "effect.modify", ref: "o_b_swing", field: "duration", value: lit(1), target: "owner" })],
            ),
          ]),
        ],
      },
    ],
  };

  it("emits if/else branching for buff presence check", () => {
    const events = generateDsl(entity);
    const code = events[0].code;

    expect(code).toContain("!(scr_instance_exists_in_list(o_b_swing, owner.buffs))");
    expect(code).toContain("scr_effect_create(o_b_swing, 1, owner, owner)");
    expect(code).toContain("else");
  });
});

// ═══════════════════════════════════════════════════════════
// 6. onAttack slot — instance_exists + is_deal_damage guards
// ═══════════════════════════════════════════════════════════

describe("generateDsl: onAttack slot guards", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_test_attack",
    handlers: [
      {
        slot: "passive.onAttack",
        blocks: [
          action({ verb: "stat.temp", key: "CRT", value: lit(5), duration: lit(3) }),
        ],
      },
    ],
  };

  it("wraps body in instance_exists + is_deal_damage guards", () => {
    const events = generateDsl(entity);
    const expected = `\
event_inherited();
if (instance_exists(target) && instance_exists(owner))
{
    if (owner.is_deal_damage)
    {
        scr_temp_effect_update(object_index, owner, "CRT", 5, 3);
    }
}`;

    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// 7. State variables → Create_0
// ═══════════════════════════════════════════════════════════

describe("generateDsl: state variables", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_test_state",
    state: [
      { type: "counter", name: "save_counter", initial: 0 },
      { type: "flag", name: "is_active", initial: false },
      { type: "ref", name: "last_target" },
    ],
    handlers: [
      {
        slot: "passive.formula",
        blocks: [
          action({ verb: "stat.formula", key: "max_hp", value: lit(5) }),
        ],
      },
    ],
  };

  it("generates Create_0 with state variable initializations", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(2); // Create_0 + Other_17

    const create0 = events.find((e) => e.filename.includes("Create_0"));
    expect(create0).toBeDefined();
    expect(create0!.code).toContain("event_inherited();");
    expect(create0!.code).toContain("save_counter = 0;");
    expect(create0!.code).toContain("is_active = false;");
    expect(create0!.code).toContain("last_target = noone;");
  });
});

// ═══════════════════════════════════════════════════════════
// 8. Raw GML escape hatch
// ═══════════════════════════════════════════════════════════

describe("generateDsl: raw_gml action", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_test_raw",
    handlers: [
      {
        slot: "passive.onTurnCalc",
        blocks: [
          { type: "raw_gml", code: "var _count = 0;\n_count += instance_number(o_unit);" },
        ],
      },
    ],
  };

  it("emits raw GML verbatim inside guards", () => {
    const events = generateDsl(entity);
    const code = events[0].code;

    expect(code).toContain("var _count = 0;");
    expect(code).toContain("_count += instance_number(o_unit);");
  });
});

// ═══════════════════════════════════════════════════════════
// 9. Buff entity — onApply + onTurn
// ═══════════════════════════════════════════════════════════

describe("generateDsl: buff entity (onTick + onDamageTaken)", () => {
  const entity: DslEntity = {
    kind: "buff",
    name: "o_b_test_buff",
    handlers: [
      {
        slot: "buff.onTick",
        blocks: [
          action({ verb: "stat.boost", key: "Weapon_Damage", value: lit(10), target: "owner" }),
        ],
      },
      {
        slot: "buff.onDamageTaken",
        blocks: [
          action({ verb: "heal.hp", amount: lit(5), target: "owner" }),
        ],
      },
    ],
  };

  it("generates onTick (Other_10) with event_inherited at end", () => {
    const events = generateDsl(entity);
    const apply = events.find((e) => e.filename.includes("Other_10"));
    expect(apply).toBeDefined();

    const expected = `\
owner.Weapon_Damage += 10;
event_inherited();`;
    expect(normalize(apply!.code)).toBe(normalize(expected));
  });

  it("generates onDamageTaken (Other_11) with event_inherited at end", () => {
    const events = generateDsl(entity);
    const turn = events.find((e) => e.filename.includes("Other_11"));
    expect(turn).toBeDefined();

    const expected = `\
scr_restore_hp(owner, 5);
event_inherited();`;
    expect(normalize(turn!.code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// 10. Multiple handlers → multiple event files
// ═══════════════════════════════════════════════════════════

describe("generateDsl: multiple handlers", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_test_multi_handler",
    handlers: [
      {
        slot: "passive.formula",
        blocks: [action({ verb: "stat.formula", key: "CRT", value: lit(5) })],
      },
      {
        slot: "passive.onKill",
        blocks: [action({ verb: "heal.hp", amount: lit(20), target: "owner" })],
      },
    ],
  };

  it("generates correct number of event files", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(2);
    expect(events[0].filename).toContain("Other_17");
    expect(events[1].filename).toContain("Other_19");
  });

  it("onKill has event_inherited at start + is_open guard", () => {
    const events = generateDsl(entity);
    const kill = events[1];
    const expected = `\
event_inherited();
if (is_open)
{
    scr_restore_hp(owner, 20);
}`;
    expect(normalize(kill.code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// 11. Condition: and / or / not composition
// ═══════════════════════════════════════════════════════════

describe("generateDsl: compound conditions", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_test_cond",
    handlers: [
      {
        slot: "passive.onDefend",
        blocks: [
          when(
            {
              pred: "and",
              conditions: [
                { pred: "weapon.is", type: "shield" },
                { pred: "chance", percent: lit(50) },
              ],
            },
            [action({ verb: "stat.temp", key: "Block_Power", value: lit(10), duration: lit(3) })],
          ),
        ],
      },
    ],
  };

  it("emits AND-combined condition", () => {
    const events = generateDsl(entity);
    const code = events[0].code;
    expect(code).toContain(
      '(scr_is_weapon_type_any_hand("shield")) && (scr_chance_value(50))',
    );
  });
});

// ═══════════════════════════════════════════════════════════
// 12. preAttack slot — no event_inherited
// ═══════════════════════════════════════════════════════════

describe("generateDsl: preAttack slot (no event_inherited)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_test_preattack",
    handlers: [
      {
        slot: "passive.onPreAttack",
        blocks: [
          action({ verb: "stat.boost", key: "CRT", value: lit(5), target: "owner" }),
        ],
      },
    ],
  };

  it("has is_open guard but no event_inherited", () => {
    const events = generateDsl(entity);
    const expected = `\
if (is_open)
{
    owner.CRT += 5;
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
    expect(events[0].code).not.toContain("event_inherited");
  });
});

// ═══════════════════════════════════════════════════════════
// ROUND-TRIP VALIDATION — DSL entities vs datamine GML
// ═══════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════
// RT-1. finish_him — preAttack, HP-based branching
//
// Datamine Other_20:
//   event_inherited();
//   if (is_open)
//   {
//       if (is_enemy_skill || scr_is_weapon_type_any_hand("2haxe"))
//       {
//           if (target.HP >= (target.max_hp * 0.5))
//           {
//               with (owner) { Bodypart_Damage += 15; Hit_Chance += 4; }
//           }
//           else
//           {
//               with (owner) { Weapon_Damage += 10; FMB -= 4; }
//           }
//       }
//   }
//
// Modder output differences vs datamine:
//   - No event_inherited (preAttack → none)
//   - No is_enemy_skill (NPC boilerplate)
//   - owner.X += Y instead of with(owner) { X += Y } (equivalent)
//   - FMB += -4 instead of FMB -= 4 (equivalent)
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: finish_him", () => {
  const entity: DslEntity = {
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
              [
                action({ verb: "stat.boost", key: "Bodypart_Damage", value: lit(15) }),
                action({ verb: "stat.boost", key: "Hit_Chance", value: lit(4) }),
              ],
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

  it("generates correct filename", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_pass_skill_finish_him_Other_20.gml");
  });

  it("matches expected GML structure", () => {
    const events = generateDsl(entity);
    const expected = `\
if (is_open)
{
    if (scr_is_weapon_type_any_hand("2haxe"))
    {
        if (target.HP >= (target.max_hp * 0.5))
        {
            owner.Bodypart_Damage += 15;
            owner.Hit_Chance += 4;
        }
        else
        {
            owner.Weapon_Damage += 10;
            owner.FMB += -4;
        }
    }
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });

  it("has no event_inherited (preAttack)", () => {
    const events = generateDsl(entity);
    expect(events[0].code).not.toContain("event_inherited");
  });
});

// ═══════════════════════════════════════════════════════════
// RT-2. bonebreaker — preAttack, armor durability branching
//
// Datamine Other_20:
//   event_inherited();
//   if (is_open && (is_enemy_skill || scr_is_weapon_type_any_hand("2hmace")))
//   {
//       if (object_is_ancestor(target.object_index, o_unit))
//       {
//           if (target.ArmorDurability < 50)
//           {
//               with (owner) { Bodypart_Damage += 20; }
//           }
//           else
//           {
//               with (owner) { Armor_Damage += 35; }
//           }
//       }
//   }
//
// Modder output differences:
//   - No event_inherited, no is_enemy_skill
//   - weapon+unit as AND condition (nested ifs in datamine)
//   - owner.X += Y instead of with(owner) { X += Y }
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: bonebreaker", () => {
  const entity: DslEntity = {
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

  it("generates correct filename", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_pass_skill_bonebreaker_Other_20.gml");
  });

  it("matches expected GML structure", () => {
    const events = generateDsl(entity);
    const expected = `\
if (is_open)
{
    if ((scr_is_weapon_type_any_hand("2hmace")) && (object_is_ancestor(target.object_index, o_unit)))
    {
        if (target.ArmorDurability < 50)
        {
            owner.Bodypart_Damage += 20;
        }
        else
        {
            owner.Armor_Damage += 35;
        }
    }
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-3. from_the_shadow Other_15 — onAttack, attack_result + not(has.buff)
//
// Datamine Other_15:
//   event_inherited();
//   if (is_open && instance_exists(target))
//   {
//       if (is_enemy_skill || scr_is_weapon_type_any_hand("dagger"))
//       {
//           if (attack_result != "miss" && !scr_instance_exists_in_list(5664, target.buffs))
//           {
//               scr_effect_create(5664, 1, target, target);
//               scr_temp_effect_update(object_index, target, "Damage_Received", 33, 3);
//           }
//       }
//   }
//
// Modder output differences:
//   - Guards: instance_exists(target) && instance_exists(owner) + is_deal_damage (onAttack standard)
//   - No is_enemy_skill
//   - Buff ref as symbol (o_b_exposed) not numeric ID (5664)
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: from_the_shadow Other_15 (onAttack)", () => {
  const entity: DslEntity = {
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
    ],
  };

  it("matches expected GML structure", () => {
    const events = generateDsl(entity);
    const expected = `\
event_inherited();
if (instance_exists(target) && instance_exists(owner))
{
    if (owner.is_deal_damage)
    {
        if ((scr_is_weapon_type_any_hand("dagger")) && (attack_result != "miss") && (!(scr_instance_exists_in_list(o_b_exposed, target.buffs))))
        {
            scr_effect_create(o_b_exposed, 1, target, owner);
            scr_temp_effect_update(object_index, target, "Damage_Received", 33, 3);
        }
    }
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-4. from_the_shadow Other_20 — preAttack, target.state condition
//
// Datamine Other_20:
//   if (is_open && instance_exists(target))
//   {
//       if (is_enemy_skill || scr_is_weapon_type_any_hand("dagger"))
//       {
//           if (!is_player(target))
//           {
//               if ((target.state != "attack" && target.state != "threat")
//                   || scr_instance_exists_in_list(5874, target.buffs))
//               {
//                   with (owner) { Weapon_Damage += 25; Armor_Piercing += 25; }
//               }
//           }
//       }
//   }
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: from_the_shadow Other_20 (preAttack)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_from_the_shadow",
    handlers: [
      {
        slot: "passive.onPreAttack",
        blocks: [
          when(
            {
              pred: "and",
              conditions: [
                { pred: "weapon.is", type: "dagger" },
                { pred: "target.is", check: "enemy" },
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

  it("matches expected GML with target.state conditions", () => {
    const events = generateDsl(entity);
    const expected = `\
if (is_open)
{
    if ((scr_is_weapon_type_any_hand("dagger")) && (!is_player(target)) && (((target.state != "attack") && (target.state != "threat")) || (scr_instance_exists_in_list(o_b_stun, target.buffs))))
    {
        owner.Weapon_Damage += 25;
        owner.Armor_Piercing += 25;
    }
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-5. fight_to_death Other_14 — onDefend, attack_result condition
//
// Validates attack_result variable name and string quoting.
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: fight_to_death Other_14 (onDefend)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_fight_to_death",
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
    ],
  };

  it("uses attack_result variable with quoted string value", () => {
    const events = generateDsl(entity);
    const expected = `\
event_inherited();
if (is_open)
{
    if ((scr_is_weapon_type_any_hand("2hsword")) && (attack_result != "miss"))
    {
        scr_temp_effect_update(object_index, owner, "PRR", 3, 5, 3);
        scr_temp_effect_update(object_index, owner, "Block_Recovery", 5, 5, 3);
    }
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-6. battle_thirst Other_12 — buff onRemove, effect.extend + animation
//
// Datamine Other_12:
//   event_inherited();
//   if (is_crit)
//   {
//       scr_modifer_duration_change(1);
//       with (owner) { scr_guiAnimation_ext(x, y, 1049, 1, 1); }
//   }
//
// Note: datamine uses `is_crit` (boolean) but our DSL uses
// attack.result == "crit" → emits `attack_result == "crit"`.
// This is a known buff-context difference (is_crit vs attack_result).
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: battle_thirst Other_12 (buff onDealDamage)", () => {
  const entity: DslEntity = {
    kind: "buff",
    name: "o_b_battle_thirst",
    handlers: [
      {
        slot: "buff.onDealDamage",
        blocks: [
          when(
            { pred: "attack.result", op: "==", value: "crit" },
            [
              action({ verb: "effect.extend", turns: lit(1) }),
              action({ verb: "animation", sprite: "1049" }),
            ],
          ),
        ],
      },
    ],
  };

  it("emits scr_modifer_duration_change + with(owner) animation", () => {
    const events = generateDsl(entity);
    const expected = `\
if (attack_result == "crit")
{
    scr_modifer_duration_change(1);
    with (owner)
    {
        scr_guiAnimation_ext(x, y, 1049, 1, 1);
    }
}
event_inherited();`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-7. safe_distance Other_16 — turnCalc, nearby enemy count → formula
//
// Datamine Other_16:
//   event_inherited();
//   ds_map_clear(data);
//   var _enemy_count = scr_enemy_count_player(5);
//   if (_enemy_count)
//   {
//       ds_map_add(data, "Pyromantic_Power", 5 * _enemy_count);
//       ds_map_add(data, "Miracle_Chance", 3 * _enemy_count);
//   }
//
// Modder output differences:
//   - No ds_map_clear (we use ds_map_replace → always overwrites)
//   - ds_map_replace vs ds_map_add (functionally equivalent)
//   - nearby.enemyCount emits with(owner) + is_player branch
//   - Range uses literal 5 not VSN (safe_distance checks range=5)
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: safe_distance", () => {
  const entity: DslEntity = {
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
              { type: "action", action: { verb: "stat.formula", key: "Pyromantic_Power", value: binop("*", lit(5), { t: "nearby_count", range: lit(5) } satisfies Expr) } },
              { type: "action", action: { verb: "stat.formula", key: "Miracle_Chance", value: binop("*", lit(3), { t: "nearby_count", range: lit(5) } satisfies Expr) } },
            ],
          },
        ],
      },
    ],
  };

  it("emits turnCalc with nearby.enemyCount guard + formulas", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_pass_skill_safe_distance_Other_16.gml");

    const code = events[0].code;
    // event_inherited at start (turnCalc)
    expect(code).toMatch(/^event_inherited\(\);/);
    // is_open guard
    expect(code).toContain("if (is_open)");
    // with(owner) for enemy count
    expect(code).toContain("with (owner)");
    expect(code).toContain("scr_enemy_count_player(VSN)");
    // stat formulas inside the count check
    expect(code).toContain('ds_map_replace(data, "Pyromantic_Power"');
    expect(code).toContain('ds_map_replace(data, "Miracle_Chance"');
    // nearby_count expr used in value
    expect(code).toContain("5 * scr_enemy_count_player(5)");
    expect(code).toContain("3 * scr_enemy_count_player(5)");
  });
});

// ═══════════════════════════════════════════════════════════
// RT-8. dazing_strikes Other_15 — onAttack, or(has.buff) + stat.temp on target
//
// Datamine Other_15:
//   event_inherited();
//   if (instance_exists(target) && instance_exists(owner))
//   {
//       if (owner.is_deal_damage && (is_enemy_skill || scr_is_weapon_type_any_hand("mace")))
//       {
//           if (scr_instance_exists_in_list(5864, target.buffs)
//             || scr_instance_exists_in_list(5861, target.buffs)
//             || scr_instance_exists_in_list(5862, target.buffs))
//           {
//               var _duration = 5 + (1 * !is_player(target));
//               scr_temp_effect_update(object_index, target, "Hit_Chance", -5, _duration, 3);
//               scr_temp_effect_update(object_index, target, "Weapon_Damage", -5, _duration, 3);
//               scr_temp_effect_update(object_index, target, "FMB", 5, _duration, 3);
//           }
//       }
//   }
//
// Modder differences:
//   - No is_enemy_skill, no NPC duration bonus (5 + 1*!is_player)
//   - is_deal_damage in outer guard (not combined with weapon)
//   - Buff IDs as symbols (o_b_daze etc)
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: dazing_strikes", () => {
  const entity: DslEntity = {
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

  it("matches expected GML with onAttack guards + or(has.buff)", () => {
    const events = generateDsl(entity);
    const expected = `\
event_inherited();
if (instance_exists(target) && instance_exists(owner))
{
    if (owner.is_deal_damage)
    {
        if ((scr_is_weapon_type_any_hand("mace")) && ((scr_instance_exists_in_list(o_b_daze, target.buffs)) || (scr_instance_exists_in_list(o_b_stun, target.buffs)) || (scr_instance_exists_in_list(o_b_knockback, target.buffs))))
        {
            scr_temp_effect_update(object_index, target, "Hit_Chance", -5, 5, 3);
            scr_temp_effect_update(object_index, target, "Weapon_Damage", -5, 5, 3);
            scr_temp_effect_update(object_index, target, "FMB", 5, 5, 3);
        }
    }
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-9. conduit Other_19 — onKill, cooldown.category with is_player branch
//
// Datamine Other_19:
//   event_inherited();
//   if (instance_exists(target) && is_open)
//   {
//       if (scr_instance_exists_in_list(8696, target.buffs))
//       {
//           if (is_player(owner))
//               scr_skill_category_change_KD(5787, 3);
//           else
//               scr_skill_category_change_KD_enemy(owner, -3, "electromancy");
//       }
//   }
//
// Modder differences:
//   - Buff ref as symbol not numeric ID
//   - is_open guard always present (datamine has is_open in combined condition)
//   - skillTreeId=5787 emitted for player path
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: conduit Other_19 (onKill, cooldown.category)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_conduit",
    displayName: "Conduit",
    handlers: [
      {
        slot: "passive.onKill",
        blocks: [
          when({ pred: "has.buff", ref: "o_b_static_charge", target: "target" }, [
            action({ verb: "cooldown.category", skill: "electromancy", turns: lit(3), skillTreeId: 5787 }),
          ]),
        ],
      },
    ],
  };

  it("emits is_player branch for cooldown.category", () => {
    const events = generateDsl(entity);
    const expected = `\
event_inherited();
if (is_open)
{
    if (scr_instance_exists_in_list(o_b_static_charge, target.buffs))
    {
        if (is_player(owner))
        {
            scr_skill_category_change_KD(5787, 3);
        }
        else
        {
            scr_skill_category_change_KD_enemy(owner, -3, "electromancy");
        }
    }
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-10. conduit Other_13 — onCast, drain.mp + heal.mp with(target/owner) context
//
// Datamine Other_13:
//   event_inherited();
//   if (instance_exists(target) && is_open && object_is_ancestor(target.object_index, o_unit))
//   {
//       if (scr_instance_exists_in_list(8696, target.buffs))
//       {
//           if (target.MP > 0)
//           {
//               var _mp = damage * 0.2;
//               var _name = scr_actionsLogGetName(id);
//               with (target) { scr_restore_mp(id, -_mp, _name); }
//               with (owner) { scr_restore_mp(id, _mp, _name); }
//           }
//       }
//   }
//
// Modder differences:
//   - our guards: is_open only (datamine adds instance_exists + o_unit check)
//   - drain.mp/heal.mp emit with(target/owner) + scr_restore_mp(id, ±amount, name)
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: conduit Other_13 (onCast, drain/heal MP)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_conduit",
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
              action({ verb: "heal.mp", amount: binop("*", ref("damage"), lit(0.2)), target: "owner" }),
            ],
          ),
        ],
      },
    ],
  };

  it("emits with(target/owner) scr_restore_mp pattern", () => {
    const events = generateDsl(entity);
    const code = events[0].code;

    // drain.mp → with(target) { scr_restore_mp(id, -(amount), name); }
    expect(code).toContain("with (target)");
    expect(code).toContain("scr_restore_mp(id, -(damage * 0.2), _name);");

    // heal.mp → with(owner) { scr_restore_mp(id, amount, name); }
    expect(code).toContain("with (owner)");
    expect(code).toContain("scr_restore_mp(id, damage * 0.2, _name);");

    // log name extraction
    expect(code).toContain("var _name = scr_actionsLogGetName(id);");
  });
});

// ═══════════════════════════════════════════════════════════
// RT-11. battle_thirst Other_15 — buff.statRecalc, with(target) + other.data
//
// Datamine Other_15:
//   event_inherited();
//   with (target)
//   {
//       var _hp = 100 - ((HP / max_hp) * 100);
//       ds_map_replace(other.data, "Weapon_Damage", 0.4 * _hp);
//       ds_map_replace(other.data, "CRT", 0.2 * _hp);
//       ...
//   }
//
// Modder differences:
//   - Inlines the HP expression instead of local var _hp
//   - Uses other.data (codegen now handles this via withTarget flag)
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: battle_thirst Other_15 (buff.statRecalc with(target))", () => {
  // HP expression: 100 - ((HP / max_hp) * 100) — expressed inline in DSL values
  const missingHp = binop("-", lit(100), binop("*", binop("/", ref("target.HP"), ref("target.max_hp")), lit(100)));

  const entity: DslEntity = {
    kind: "buff",
    name: "o_b_battle_thirst",
    displayName: "Battle Thirst",
    handlers: [
      {
        slot: "buff.statRecalc",
        blocks: [
          { type: "action", action: { verb: "stat.formula", key: "Weapon_Damage", value: binop("*", lit(0.4), missingHp) } },
          { type: "action", action: { verb: "stat.formula", key: "CRT", value: binop("*", lit(0.2), missingHp) } },
          { type: "action", action: { verb: "stat.formula", key: "CRTD", value: binop("*", lit(0.5), missingHp) } },
          { type: "action", action: { verb: "stat.formula", key: "Lifesteal", value: binop("*", lit(0.2), missingHp) } },
          { type: "action", action: { verb: "stat.formula", key: "Manasteal", value: binop("*", lit(0.4), missingHp) } },
        ],
      },
    ],
  };

  it("wraps body in with(target) and uses other.data", () => {
    const events = generateDsl(entity);
    const code = events[0].code;

    // event_inherited at start (buff.statRecalc)
    expect(code).toMatch(/^event_inherited\(\);/);
    // with(target) wrapper
    expect(code).toContain("with (target)");
    // Uses other.data instead of data
    expect(code).toContain('ds_map_replace(other.data, "Weapon_Damage"');
    expect(code).toContain('ds_map_replace(other.data, "CRT"');
    expect(code).not.toContain('ds_map_replace(data,');
  });

  it("matches exact expected GML structure", () => {
    const events = generateDsl(entity);
    const expected = `\
event_inherited();
with (target)
{
    ds_map_replace(other.data, "Weapon_Damage", 0.4 * (100 - HP / max_hp * 100));
    ds_map_replace(other.data, "CRT", 0.2 * (100 - HP / max_hp * 100));
    ds_map_replace(other.data, "CRTD", 0.5 * (100 - HP / max_hp * 100));
    ds_map_replace(other.data, "Lifesteal", 0.2 * (100 - HP / max_hp * 100));
    ds_map_replace(other.data, "Manasteal", 0.4 * (100 - HP / max_hp * 100));
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-12. blow_after_blow Other_13 — onCast, not(has.buff) + effect.apply / effect.modify
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: blow_after_blow", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_blow_after_blow",
    displayName: "Blow After Blow",
    handlers: [
      {
        slot: "passive.onCast",
        blocks: [
          when({ pred: "weapon.is", type: "2hmace" }, [
            when(
              { pred: "not", condition: { pred: "has.buff", ref: "o_b_swing", target: "owner" } },
              [action({ verb: "effect.apply", ref: "o_b_swing", duration: lit(1), target: "owner" })],
              [action({ verb: "effect.modify", ref: "o_b_swing", field: "duration", value: lit(1), target: "owner" })],
            ),
            action({ verb: "stat.temp", key: "MP_Restoration", value: lit(15), duration: lit(4), stacks: lit(2) }),
          ]),
        ],
      },
    ],
  };

  it("emits not(has.buff) + effect.apply/modify if/else", () => {
    const events = generateDsl(entity);
    const expected = `\
event_inherited();
if (is_open)
{
    if (scr_is_weapon_type_any_hand("2hmace"))
    {
        if (!(scr_instance_exists_in_list(o_b_swing, owner.buffs)))
        {
            scr_effect_create(o_b_swing, 1, owner, owner);
        }
        else
        {
            var _buff = scr_find_buff_in_list(o_b_swing, owner.buffs);
            if (_buff != noone)
            {
                _buff.duration = 1;
            }
        }
        scr_temp_effect_update(object_index, owner, "MP_Restoration", 15, 4, 2);
    }
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-13. gloat Other_20 — preAttack, stat.boost + call("buff_count")
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: gloat", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_gloat",
    displayName: "Gloat",
    handlers: [
      {
        slot: "passive.onPreAttack",
        blocks: [
          when({ pred: "weapon.is", type: "sword" }, [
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

  it("emits stat.boost with call expr on preAttack", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_pass_skill_gloat_Other_20.gml");

    const expected = `\
if (is_open)
{
    if (scr_is_weapon_type_any_hand("sword"))
    {
        owner.CRT += 1.5 * buff_count(target, "o_b_wound", "o_b_bleed");
        owner.Weapon_Damage += 3 * buff_count(target, "o_b_wound", "o_b_bleed");
        owner.Manasteal += 3 * buff_count(target, "o_b_wound", "o_b_bleed");
    }
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-14. blood_craze — buff.statRecalc (other.stage) + onDealDamage (state.increment, sound, animation)
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: blood_craze", () => {
  const entity: DslEntity = {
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
          when(
            {
              pred: "and",
              conditions: [
                { pred: "attack.result", op: "!=", value: "block" },
                { pred: "attack.result", op: "!=", value: "miss" },
                { pred: "attack.result", op: "!=", value: "fumbleBlock" },
                { pred: "attack.result", op: "!=", value: "critBlock" },
              ],
            },
            [
              action({ verb: "state.increment", name: "stage", max: lit(6) }),
              { type: "raw_gml", code: "event_user(5);" },
              action({ verb: "animation", sprite: "1755" }),
              action({ verb: "sound", asset: "1787" }),
            ],
          ),
        ],
      },
    ],
  };

  it("emits Create_0 with state variable", () => {
    const events = generateDsl(entity);
    const create = events.find(e => e.filename.includes("Create_0"));
    expect(create).toBeDefined();
    expect(create!.code).toContain("stage = 1;");
  });

  it("emits onAttack with other.stage (ref transform)", () => {
    const events = generateDsl(entity);
    const onAttack = events.find(e => e.filename.includes("Other_15"))!;
    const expected = `\
event_inherited();
with (target)
{
    ds_map_replace(other.data, "Weapon_Damage", 6 * other.stage);
    ds_map_replace(other.data, "CRT", 3 * other.stage);
}`;
    expect(normalize(onAttack.code)).toBe(normalize(expected));
  });

  it("emits onRemove with state.increment + animation + sound", () => {
    const events = generateDsl(entity);
    const onRemove = events.find(e => e.filename.includes("Other_12"))!;
    const expected = `\
if ((attack_result != "block") && (attack_result != "miss") && (attack_result != "fumbleBlock") && (attack_result != "critBlock"))
{
    stage = min(stage + 1, 6);
    event_user(5);
    with (owner)
    {
        scr_guiAnimation_ext(x, y, 1755, 1, 1);
    }
    scr_audio_play_at(1787);
}
event_inherited();`;
    expect(normalize(onRemove.code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-15. inner_reserves — StateVar system + heal.mp + state.set/decrement + formula
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: inner_reserves", () => {
  const entity: DslEntity = {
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
          when(
            { pred: "state.check", name: "save_counter", op: "==", value: lit(0) },
            [
              when(
                { pred: "stat.compare", key: "MP", target: "owner", op: "<", value: binop("*", ref("owner.max_mp"), lit(0.5)) },
                [
                  action({
                    verb: "heal.mp",
                    amount: binop("/", binop("*", ref("owner.max_mp"), call("math_round", binop("+", lit(10), ref("owner.WIL")))), lit(100)),
                    target: "owner",
                  }),
                  action({
                    verb: "state.set",
                    name: "save_counter",
                    value: call("math_round", binop("-", lit(25), binop("*", lit(0.5), ref("owner.Vitality")))),
                  }),
                ],
              ),
            ],
            [
              action({ verb: "state.decrement", name: "save_counter" }),
            ],
          ),
        ],
      },
      {
        slot: "passive.formula",
        blocks: [
          action({ verb: "stat.formula", key: "Regen_MP", value: call("math_round", binop("+", lit(10), ref("owner.WIL"))) }),
          action({ verb: "stat.formula", key: "CD", value: call("math_round", binop("-", lit(25), binop("*", lit(0.5), ref("owner.Vitality")))) }),
        ],
      },
    ],
  };

  it("emits Create_0 with save_counter init", () => {
    const events = generateDsl(entity);
    const create = events.find(e => e.filename.includes("Create_0"));
    expect(create).toBeDefined();
    expect(create!.code).toContain("save_counter = 0;");
  });

  it("emits onTurnCalc with state.check/set/decrement + heal.mp", () => {
    const events = generateDsl(entity);
    const turnCalc = events.find(e => e.filename.includes("Other_16"))!;
    const code = turnCalc.code;

    // Structure: state.check guard
    expect(code).toContain("if (save_counter == 0)");
    // MP threshold check
    expect(code).toContain("owner.MP < owner.max_mp * 0.5");
    // heal.mp with(owner) pattern
    expect(code).toContain("with (owner)");
    expect(code).toContain("scr_restore_mp(id,");
    expect(code).toContain("scr_actionsLogGetName(id)");
    // state.set with math_round
    expect(code).toContain("save_counter = math_round(25 - 0.5 * owner.Vitality);");
    // else branch: state.decrement
    expect(code).toContain("save_counter--;");
  });

  it("emits formula (Other_17) with math_round expressions", () => {
    const events = generateDsl(entity);
    const formula = events.find(e => e.filename.includes("Other_17"))!;
    const expected = `\
if (is_open)
{
    ds_map_clear(data);
    ds_map_replace(data, "Regen_MP", math_round(10 + owner.WIL));
    ds_map_replace(data, "CD", math_round(25 - 0.5 * owner.Vitality));
}
event_inherited();`;
    expect(normalize(formula.code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-16: spell.onHit — basic damage + effect (simplest spell, aoe base)
//
// Verifies:
//  - Correct filename (Other_10 for aoe onHit)
//  - No automatic event_inherited() (spell.onHit inheritedPos = "none")
//  - damage.calc emits DamageType_Damage assignment
//  - effect.apply on target works in spell context
// ═══════════════════════════════════════════════════════════

describe("generateDsl: spell.onHit — damage + effect (RT-16)", () => {
  const entity: DslEntity = {
    kind: "aoe",
    name: "o_test_missile",
    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          action({ verb: "damage.calc", damageType: "Arcane", amount: lit(10) }),
          action({ verb: "effect.apply", ref: "o_b_arcane_debuff", duration: lit(8), target: "target" }),
        ],
      },
    ],
  };

  it("generates correct Other_10 filename", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_test_missile_Other_10.gml");
  });

  it("has no automatic event_inherited (spell.onHit = none)", () => {
    const events = generateDsl(entity);
    expect(events[0].code).not.toContain("event_inherited()");
  });

  it("emits damage.calc + effect.apply in spell context", () => {
    const events = generateDsl(entity);
    const expected = `\
Arcane_Damage = 10;
scr_effect_create(o_b_arcane_debuff, 8, target, owner);`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-17: spell.onHit — blood_spit pattern (damage + inherited + debuff)
//
// Verifies:
//  - Manual event_inherited() via raw_gml positioned correctly
//  - Multiple damage.calc (Unholy + Caustic)
//  - chance condition with stat.temp on target
//  - Block order preserved (damage → inherited → post-hit effects)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: spell.onHit — blood_spit pattern (RT-17)", () => {
  const entity: DslEntity = {
    kind: "aoe",
    name: "o_test_dark_missile",
    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          action({ verb: "damage.calc", damageType: "Unholy", amount: lit(13) }),
          action({ verb: "damage.calc", damageType: "Caustic", amount: lit(9) }),
          { type: "raw_gml", code: "event_inherited();" },
          when({ pred: "chance", percent: lit(50) }, [
            action({ verb: "stat.temp", key: "Unholy_Resistance", value: lit(-6), duration: lit(14), target: "target" }),
          ]),
        ],
      },
    ],
  };

  it("preserves damage → inherited → effect order", () => {
    const events = generateDsl(entity);
    const expected = `\
Unholy_Damage = 13;
Caustic_Damage = 9;
event_inherited();
if (scr_chance_value(50))
{
    scr_temp_effect_update(object_index, target, "Unholy_Resistance", -6, 14);
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });

  it("stat.temp on target uses target ref directly in spell context", () => {
    const events = generateDsl(entity);
    expect(events[0].code).toContain('scr_temp_effect_update(object_index, target, "Unholy_Resistance", -6, 14)');
  });
});

// ═══════════════════════════════════════════════════════════
// RT-18: spell — all 3 event types + Create_0 (aoe base)
//
// Verifies:
//  - onHit → Other_10, ext1 → Other_11, ext2 → Other_12 (aoe base)
//  - Create_0 with state variable initialization
//  - Total 4 files generated
//  - None of the spell events have automatic event_inherited
// ═══════════════════════════════════════════════════════════

describe("generateDsl: spell — all 3 events + Create_0 (RT-18)", () => {
  const entity: DslEntity = {
    kind: "aoe",
    name: "o_test_full_spell",
    state: [
      { type: "counter", name: "hit_count", initial: 0 },
      { type: "flag", name: "is_empowered", initial: false },
    ],
    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          action({ verb: "damage.calc", damageType: "Fire", amount: lit(20) }),
        ],
      },
      {
        slot: "spell.ext1",
        blocks: [
          action({ verb: "state.increment", name: "hit_count", max: lit(5) }),
          action({ verb: "effect.apply", ref: "o_b_burning", duration: lit(5), target: "target" }),
        ],
      },
      {
        slot: "spell.ext2",
        blocks: [
          action({ verb: "self.destroy" }),
        ],
      },
    ],
  };

  it("generates 4 files (Create_0 + 3 events)", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(4);
  });

  it("generates correct filenames for all spell events", () => {
    const events = generateDsl(entity);
    const filenames = events.map(e => e.filename);
    expect(filenames).toContain("gml_Object_o_test_full_spell_Create_0.gml");
    expect(filenames).toContain("gml_Object_o_test_full_spell_Other_10.gml");
    expect(filenames).toContain("gml_Object_o_test_full_spell_Other_11.gml");
    expect(filenames).toContain("gml_Object_o_test_full_spell_Other_12.gml");
  });

  it("Create_0 initializes state variables", () => {
    const events = generateDsl(entity);
    const create = events.find(e => e.filename.includes("Create_0"))!;
    const expected = `\
event_inherited();
hit_count = 0;
is_empowered = false;`;
    expect(normalize(create.code)).toBe(normalize(expected));
  });

  it("onHit (Other_10) has no event_inherited", () => {
    const events = generateDsl(entity);
    const cast = events.find(e => e.filename.includes("Other_10"))!;
    expect(cast.code).not.toContain("event_inherited()");
    expect(cast.code).toContain("Fire_Damage = 20;");
  });

  it("ext1 (Other_11) has no event_inherited", () => {
    const events = generateDsl(entity);
    const hit = events.find(e => e.filename.includes("Other_11"))!;
    expect(hit.code).not.toContain("event_inherited()");
    expect(hit.code).toContain("hit_count = min(hit_count + 1, 5);");
    expect(hit.code).toContain("scr_effect_create(o_b_burning, 5, target, owner);");
  });

  it("ext2 (Other_12) emits self.destroy", () => {
    const events = generateDsl(entity);
    const end = events.find(e => e.filename.includes("Other_12"))!;
    expect(end.code).toContain("instance_destroy();");
  });
});

// ═══════════════════════════════════════════════════════════
// RT-19: damage.deal with params (scr_skill_damage target/showLog/isAOE)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: damage.deal with params (RT-19)", () => {
  it("emits scr_skill_damage with target only (default)", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_deal",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "damage.deal" }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe("scr_skill_damage(target);");
  });

  it("emits scr_skill_damage with isAOE flag", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_deal_aoe",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "damage.deal", isAOE: true }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe('scr_skill_damage(target, true, true, "NA", true);');
  });

  it("emits scr_skill_damage with showLog=false", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_deal_nolog",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "damage.deal", showLog: false }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe('scr_skill_damage(target, false, true, "NA", false);');
  });
});

// ═══════════════════════════════════════════════════════════
// RT-20: damage.pure (scr_pure_damage)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: damage.pure (RT-20)", () => {
  it("emits scr_pure_damage with source/target/amount", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_pure",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "damage.pure", source: "self", target: "owner",
          amount: binop("*", lit(0.03), ref("owner.max_hp")) }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe("scr_pure_damage(id, owner, 0.03 * owner.max_hp);");
  });

  it("emits scr_pure_damage with showLog=false", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_pure_silent",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "damage.pure", source: "owner", target: "target",
          amount: lit(50), showLog: false }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe("scr_pure_damage(owner, target, 50, false);");
  });
});

// ═══════════════════════════════════════════════════════════
// RT-21: damage.resolve block (event_inherited in spell.onHit)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: damage.resolve block (RT-21)", () => {
  it("emits event_inherited() at correct position", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_resolve",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "damage.calc", damageType: "Arcane", amount: lit(18) }),
        { type: "damage.resolve" },
        action({ verb: "log", name: lit("post-hit") }),
      ]}],
    };
    const events = generateDsl(entity);
    const expected = `\
Arcane_Damage = 18;
event_inherited(); // base: damage resolve
scr_actionsLogUpdate("post-hit");`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-22: stat.debuff (scr_temp_incr_atr)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: stat.debuff (RT-22)", () => {
  it("emits scr_temp_incr_atr with key/value/duration", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_debuff",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "stat.debuff", key: "Unholy_Resistance", value: lit(-6), duration: lit(14), target: "target" }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe('scr_temp_incr_atr("Unholy_Resistance", -6, 14, id, target);');
  });

  it("emits scr_temp_incr_atr with explicit source", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_debuff2",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "stat.debuff", key: "Armor", value: lit(-10), duration: lit(5),
          source: "owner", target: "target", stacks: lit(2) }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe('scr_temp_incr_atr("Armor", -10, 5, owner, target, 2);');
  });
});

// ═══════════════════════════════════════════════════════════
// RT-23: knockback (scr_cast_knockback)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: knockback (RT-23)", () => {
  it("emits scr_cast_knockback default (owner, target)", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_kb",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "knockback" }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe("scr_cast_knockback(owner, target);");
  });

  it("emits scr_cast_knockback with distance and reverse", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_kb_rev",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "knockback", source: "owner", target: "target", distance: lit(3), reverse: true }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe("scr_cast_knockback(owner, target, 3, true);");
  });
});

// ═══════════════════════════════════════════════════════════
// RT-24: weapon.attack (scr_skill_attack)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: weapon.attack (RT-24)", () => {
  it("emits scr_skill_attack with type in with(owner) block", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_wep",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "weapon.attack", type: "2hsword" }),
      ]}],
    };
    const events = generateDsl(entity);
    const expected = `\
with (owner)
{
    hit = scr_skill_attack("2hsword");
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });

  it("emits scr_skill_attack without type", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_wep2",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "weapon.attack" }),
      ]}],
    };
    const events = generateDsl(entity);
    const expected = `\
with (owner)
{
    hit = scr_skill_attack();
}`;
    expect(normalize(events[0].code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-25: impact.create + passive.dispatch
// ═══════════════════════════════════════════════════════════

describe("generateDsl: impact.create + passive.dispatch (RT-25)", () => {
  it("emits scr_skill_create_impact", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_impact",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "impact.create" }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe("scr_skill_create_impact(target.x, target.y);");
  });

  it("emits scr_skill_call_passive with all params", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_passive",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "passive.dispatch", ref: "642", caller: "owner", target: "target",
          isCrit: false, attackResult: "", damage: ref("_is_knockback") }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe('scr_skill_call_passive(642, owner, target, false, "", _is_knockback);');
  });

  it("emits scr_skill_call_passive with minimal params", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_passive_min",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "passive.dispatch", ref: "o_pass_my_passive" }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe("scr_skill_call_passive(o_pass_my_passive, id);");
  });
});

// ═══════════════════════════════════════════════════════════
// RT-26: effect.apply with overwrite
// ═══════════════════════════════════════════════════════════

describe("generateDsl: effect.apply with overwrite (RT-26)", () => {
  it("emits scr_effect_create with overwrite=true", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_effect_ow",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "effect.apply", ref: "o_b_test", duration: lit(10), target: "target", overwrite: true }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe("scr_effect_create(o_b_test, 10, target, owner, 1, true, true);");
  });

  it("emits scr_effect_create with overwrite=false", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_effect_no_ow",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "effect.apply", ref: "o_b_test2", duration: lit(5), target: "owner", overwrite: false }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe("scr_effect_create(o_b_test2, 5, owner, owner, 1, true, false);");
  });
});

// RT-27: spell.trigger verb
// ═══════════════════════════════════════════════════════════

describe("generateDsl: spell.trigger (RT-27)", () => {
  it("emits event_user(N)", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_trigger",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "spell.trigger", event: 1 }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe("event_user(1);");
  });

  it("supports different event numbers", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_trigger2",
      handlers: [{ slot: "spell.onHit", blocks: [
        action({ verb: "spell.trigger", event: 3 }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe("event_user(3);");
  });
});

// RT-28: handler guard "instance" (early exit)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: handler guard instance (RT-28)", () => {
  it("prepends instance_exists early exit before body", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_guard_inst",
      handlers: [{ slot: "spell.onHit", guards: ["instance"], blocks: [
        action({ verb: "spell.trigger", event: 1 }),
        action({ verb: "damage.calc", damageType: "Arcane", amount: lit(10) }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe(normalize([
      "if (!instance_exists(owner) || !instance_exists(target))",
      "{",
      "    exit;",
      "}",
      "event_user(1);",
      "Arcane_Damage = 10;",
    ].join("\n")));
  });
});

// RT-29: handler guard "ownerExists" (early exit)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: handler guard ownerExists (RT-29)", () => {
  it("prepends owner-only instance_exists early exit", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_guard_owner",
      handlers: [{ slot: "spell.onHit", guards: ["ownerExists"], blocks: [
        action({ verb: "state.set", name: "category", value: lit("weapon") }),
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe(normalize([
      "if (!instance_exists(owner))",
      "{",
      "    exit;",
      "}",
      'category = "weapon";',
    ].join("\n")));
  });
});

// RT-30: guard.aoeZone block
// ═══════════════════════════════════════════════════════════

describe("generateDsl: guard.aoeZone block (RT-30)", () => {
  it("wraps body blocks in AoE zone filter", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_aoe_guard",
      handlers: [{ slot: "spell.onHit", blocks: [
        { type: "guard.aoeZone", body: [
          action({ verb: "weapon.attack", type: "2hsword" }),
          action({ verb: "impact.create", target: "target" }),
        ]},
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe(normalize([
      "if (target.object_index != o_skill_aoe_zone)",
      "{",
      "    with (owner)",
      "    {",
      '        hit = scr_skill_attack("2hsword");',
      "    }",
      "    scr_skill_create_impact(target.x, target.y);",
      "}",
    ].join("\n")));
  });

  it("combined: ownerExists guard + aoeZone block", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_melee_combo",
      handlers: [{ slot: "spell.onHit", guards: ["ownerExists"], blocks: [
        action({ verb: "state.set", name: "category", value: lit("weapon") }),
        { type: "guard.aoeZone", body: [
          action({ verb: "weapon.attack", type: "sword" }),
        ]},
      ]}],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe(normalize([
      "if (!instance_exists(owner))",
      "{",
      "    exit;",
      "}",
      'category = "weapon";',
      "if (target.object_index != o_skill_aoe_zone)",
      "{",
      "    with (owner)",
      "    {",
      '        hit = scr_skill_attack("sword");',
      "    }",
      "}",
    ].join("\n")));
  });
});

// RT-31: blood_spit full roundtrip (100% typed)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: blood_spit roundtrip (RT-31)", () => {
  it("generates complete missile spell with guard + trigger + damage + debuff", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_blood_spit",
      handlers: [{
        slot: "spell.onHit",
        guards: ["instance"],
        blocks: [
          action({ verb: "damage.calc", damageType: "Unholy", amount: lit(13) }),
          action({ verb: "damage.calc", damageType: "Caustic", amount: lit(9) }),
          action({ verb: "damage.pure", source: "self", target: "owner",
            amount: binop("*", lit(0.03), ref("owner.max_hp")) }),
          { type: "damage.resolve" },
          {
            type: "if",
            condition: { pred: "state.check", name: "is_shield_block", op: "==", value: lit(false) } as Condition,
            then: [
              action({ verb: "stat.debuff", key: "Unholy_Resistance", value: lit(-6), duration: lit(14), target: "target" }),
            ],
          },
          action({ verb: "spell.trigger", event: 1 }),
        ],
      }],
    };
    const events = generateDsl(entity);
    expect(normalize(events[0].code)).toBe(normalize([
      "if (!instance_exists(owner) || !instance_exists(target))",
      "{",
      "    exit;",
      "}",
      "Unholy_Damage = 13;",
      "Caustic_Damage = 9;",
      "scr_pure_damage(id, owner, 0.03 * owner.max_hp);",
      "event_inherited(); // base: damage resolve",
      "if (is_shield_block == false)",
      "{",
      '    scr_temp_incr_atr("Unholy_Resistance", -6, 14, id, target);',
      "}",
      "event_user(1);",
    ].join("\n")));
  });
});

// RT-32: charge.onTile template (basic — stopOnHit)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: charge.onTile (RT-32)", () => {
  it("generates full charge template with stat boosts and stop on hit", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_charge",
      handlers: [{ slot: "spell.onHit", blocks: [
        { type: "charge.onTile", config: {
          statBoosts: [
            { key: "Weapon_Damage", value: lit(100), mode: "add" },
            { key: "Hit_Chance", value: lit(200), mode: "set" },
          ],
          animations: { hit: 1000, fail: 1001, miss: 1002 },
          stopOnHit: true,
          failEffect: { ref: 5862, duration: 2 },
        }},
      ]}],
    };
    const events = generateDsl(entity);
    const code = normalize(events[0].code);

    // Guard
    expect(code).toContain("if (!instance_exists(owner))");
    expect(code).toContain("instance_destroy();");
    expect(code).toContain("exit;");

    // Tile scan
    expect(code).toContain("var _target = scr_tile_get_instance(x, y, 0, 0);");
    expect(code).toContain("var hit = 0;");
    expect(code).toContain("var _stop = false;");

    // Stat save/boost/restore
    expect(code).toContain("var _saved_weapon_damage = Weapon_Damage;");
    expect(code).toContain("Weapon_Damage += 100;");
    expect(code).toContain("Hit_Chance = 200;");
    expect(code).toContain("hit = scr_skill_attack();");
    expect(code).toContain('scr_skill_set_animation(1000, "dash_attack");');
    expect(code).toContain("Weapon_Damage = _saved_weapon_damage;");
    expect(code).toContain("Hit_Chance = _saved_hit_chance;");

    // Stop on hit
    expect(code).toContain("_stop = true;");

    // Fail effect
    expect(code).toContain("scr_effect_create(5862, 2, id, id);");
    expect(code).toContain('scr_skill_set_animation(1001, "dashfail");');

    // Move on empty tile
    expect(code).toContain("scr_change_coordinat(other.x, other.y);");

    // Miss animation
    expect(code).toContain('scr_skill_set_animation(1002, "dashmiss");');
  });

  it("omits _stop = true when stopOnHit is false", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_charge_nonstop",
      handlers: [{ slot: "spell.onHit", blocks: [
        { type: "charge.onTile", config: {
          statBoosts: [
            { key: "Stagger_Chance", value: lit(66), mode: "add" },
          ],
          animations: { hit: 2000, fail: 2001, miss: 2002 },
          stopOnHit: false,
          failEffect: { ref: 5862, duration: 2 },
        }},
      ]}],
    };
    const events = generateDsl(entity);
    const lines = events[0].code.split("\n").map(l => l.trim()).filter(l => l.length > 0);

    // Should NOT have _stop = true in hit branch (only in obstacle branch)
    const stopLines = lines.filter(l => l === "_stop = true;");
    // Only one _stop = true (in obstacle branch), not in hit branch
    expect(stopLines.length).toBe(1);
  });

  it("includes preAttack blocks before scr_skill_attack", () => {
    const entity: DslEntity = {
      kind: "aoe",
      name: "o_test_charge_pre",
      handlers: [{ slot: "spell.onHit", blocks: [
        { type: "charge.onTile", config: {
          statBoosts: [
            { key: "Weapon_Damage", value: lit(0), mode: "add" },
          ],
          preAttack: [
            { type: "raw_gml", code: "if (friendly) { Weapon_Damage += -50; }" },
          ],
          animations: { hit: 3000, fail: 3001, miss: 3002 },
          stopOnHit: false,
          failEffect: { ref: 5862, duration: 2 },
        }},
      ]}],
    };
    const events = generateDsl(entity);
    const code = events[0].code;
    const preIdx = code.indexOf("if (friendly)");
    const attackIdx = code.indexOf("hit = scr_skill_attack()");
    expect(preIdx).toBeGreaterThan(-1);
    expect(attackIdx).toBeGreaterThan(preIdx);
  });
});

// ═══════════════════════════════════════════════════════════
// RT-15. dig_in Other_11 — buff.onDamageTaken
//
// Datamine Other_11:
//   event_inherited();
//   save_counter += damage;
//   if (save_counter >= 25)
//   {
//       instance_destroy();
//   }
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: dig_in Other_11 (buff.onDamageTaken)", () => {
  const entity: DslEntity = {
    kind: "buff",
    name: "o_b_dig_in",
    displayName: "Dig In",
    state: [
      { type: "counter", name: "save_counter", initial: 0 },
    ],
    handlers: [
      {
        slot: "buff.onDamageTaken",
        blocks: [
          { type: "raw_gml", code: "save_counter += damage;" },
          {
            type: "if",
            condition: { pred: "expr", expr: binop(">=", ref("save_counter"), lit(25)) },
            then: [action({ verb: "self.destroy" })],
          },
        ],
      },
    ],
  };

  it("emits Other_11 with damage accumulation and destroy", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_11"))!.code;

    const expected = `\
save_counter += damage;
if (save_counter >= 25)
{
    instance_destroy();
}
event_inherited();`;

    expect(normalize(code)).toBe(normalize(expected));
  });

  it("generates Create_0 with save_counter state var", () => {
    const events = generateDsl(entity);
    const create = events.find(e => e.filename.includes("Create_0"))!;
    expect(create.code).toContain("save_counter = 0;");
  });
});

// ═══════════════════════════════════════════════════════════
// RT-16. elusive Other_13 — buff.onHitReceived (NEW SLOT)
//
// Datamine Other_13:
//   event_inherited();
//   if (attack_result == "miss" || attack_result == "fumble" || attack_result == "fumbleBlock")
//   {
//       stage--;
//       duration += 1;
//       event_user(5);
//   }
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: elusive Other_13 (buff.onHitReceived)", () => {
  const entity: DslEntity = {
    kind: "buff",
    name: "o_b_elusive",
    displayName: "Elusive",
    state: [
      { type: "counter", name: "stage", initial: 5 },
    ],
    handlers: [
      {
        slot: "buff.onHitReceived",
        blocks: [
          {
            type: "if",
            condition: {
              pred: "or",
              conditions: [
                { pred: "attack.result", op: "==", value: "miss" },
                { pred: "attack.result", op: "==", value: "fumble" },
                { pred: "attack.result", op: "==", value: "fumbleBlock" },
              ],
            },
            then: [
              action({ verb: "state.decrement", name: "stage" }),
              { type: "raw_gml", code: "duration += 1;" },
              { type: "raw_gml", code: "event_user(5);" },
            ],
          },
        ],
      },
    ],
  };

  it("emits Other_13 with miss/fumble check and stage decrement", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_13"))!.code;

    // event_inherited at end (buff.onHitReceived)
    expect(code).toMatch(/event_inherited\(\);\s*$/);
    // miss/fumble/fumbleBlock check
    expect(code).toContain('attack_result == "miss"');
    expect(code).toContain('attack_result == "fumble"');
    expect(code).toContain('attack_result == "fumbleBlock"');
    // stage decrement
    expect(code).toContain("stage--;");
    // duration extension and buff recalc
    expect(code).toContain("duration += 1;");
    expect(code).toContain("event_user(5);");
  });
});

// ═══════════════════════════════════════════════════════════
// RT-17. honed_moves Other_14 — buff.onCallback
//
// Datamine Other_14:
//   stage -= 2;
//   event_user(5);
//
// Note: No event_inherited() in datamine — callback events are lightweight.
// Our codegen adds event_inherited() at start (slot config), which is safe
// (parent o_modificators.Other_14 is empty).
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: honed_moves Other_14 (buff.onCallback)", () => {
  const entity: DslEntity = {
    kind: "buff",
    name: "o_b_honed_moves",
    displayName: "Honed Moves",
    state: [
      { type: "counter", name: "stage", initial: 1 },
    ],
    handlers: [
      {
        slot: "buff.onCallback",
        blocks: [
          action({ verb: "state.set", name: "stage", value: binop("-", ref("stage"), lit(2)) }),
          { type: "raw_gml", code: "event_user(5);" },
        ],
      },
    ],
  };

  it("emits Other_14 with stage -= 2 and recalc", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_14"))!.code;

    // event_inherited at start (buff.onCallback slot config)
    expect(code).toMatch(/^event_inherited\(\);/);
    // stage = stage - 2 (state.set with binop)
    expect(code).toContain("stage = stage - 2;");
    // recalc trigger
    expect(code).toContain("event_user(5);");
  });
});

// ═══════════════════════════════════════════════════════════
// RT-18. honed_moves Other_19 — buff.onKill
//
// Datamine Other_19:
//   event_inherited();
//   scr_modifer_duration_change(2);
//   with (target)
//   {
//       scr_guiAnimation_ext(x, y, 1204, 1, 1, 1, 16777215, 0);
//   }
//
// Modder difference: animation wraps with(owner) not with(target).
// In onKill context, `target` = buff bearer, `attacker_target` = killed enemy.
// Datamine animates on target (the bearer) — our animation verb does with(owner) which is the same.
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: honed_moves Other_19 (buff.onKill)", () => {
  const entity: DslEntity = {
    kind: "buff",
    name: "o_b_honed_moves",
    displayName: "Honed Moves",
    handlers: [
      {
        slot: "buff.onKill",
        blocks: [
          action({ verb: "effect.extend", turns: lit(2) }),
          action({ verb: "animation", sprite: "1204" }),
        ],
      },
    ],
  };

  it("emits Other_19 with duration change and animation", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_19"))!.code;

    const expected = `\
event_inherited();
scr_modifer_duration_change(2);
with (owner)
{
    scr_guiAnimation_ext(x, y, 1204, 1, 1);
}`;

    expect(normalize(code)).toBe(normalize(expected));
  });
});

// ═══════════════════════════════════════════════════════════
// RT-19. exaltation Other_20 — buff.onPreAttack
//
// Datamine Other_20:
//   event_inherited();
//   with (attacker)
//   {
//       Hit_Chance -= 26;
//       FMB += 26;
//   }
//
// Note: `attacker` is not yet a DSL TargetRef, so this uses raw_gml.
// This validates the onPreAttack slot generates correct event structure.
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: exaltation Other_20 (buff.onPreAttack)", () => {
  const entity: DslEntity = {
    kind: "buff",
    name: "o_b_exaltation",
    displayName: "Exaltation",
    handlers: [
      {
        slot: "buff.onPreAttack",
        blocks: [
          {
            type: "raw_gml",
            code: `with (attacker)\n{\n    Hit_Chance -= 26;\n    FMB += 26;\n}`,
          },
        ],
      },
    ],
  };

  it("emits Other_20 with no event_inherited (onPreAttack = none)", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_20"))!.code;

    // onPreAttack has inheritedPos: "none"
    expect(code).not.toContain("event_inherited()");
    // raw_gml for attacker context
    expect(code).toContain("with (attacker)");
    expect(code).toContain("Hit_Chance -= 26;");
    expect(code).toContain("FMB += 26;");
  });
});

// ═══════════════════════════════════════════════════════════
// RT-20. honed_moves multi-event — exercises 4 buff slots in one entity
//
// Create_0: stage=1, max_stage=4, max_duration=12
// Other_14 (onCallback): stage -= 2; eu(5)
// Other_15 (statRecalc): with(target) { ds_map formulas × 4 }
// Other_19 (onKill): duration +2, animation
// ═══════════════════════════════════════════════════════════

describe("generateDsl RT: honed_moves multi-event (4 buff slots)", () => {
  const entity: DslEntity = {
    kind: "buff",
    name: "o_b_honed_moves",
    displayName: "Honed Moves",
    state: [
      { type: "counter", name: "stage", initial: 1 },
    ],
    handlers: [
      {
        slot: "buff.onCallback",
        blocks: [
          action({ verb: "state.set", name: "stage", value: binop("-", ref("stage"), lit(2)) }),
          { type: "raw_gml", code: "event_user(5);" },
        ],
      },
      {
        slot: "buff.statRecalc",
        blocks: [
          action({ verb: "stat.formula", key: "Mainhand_Efficiency", value: binop("*", ref("stage"), lit(4)) }),
          action({ verb: "stat.formula", key: "Offhand_Efficiency", value: binop("*", ref("stage"), lit(4)) }),
          action({ verb: "stat.formula", key: "Hit_Chance", value: binop("*", ref("stage"), lit(3)) }),
          action({ verb: "stat.formula", key: "FMB", value: binop("*", ref("stage"), lit(-3)) }),
        ],
      },
      {
        slot: "buff.onKill",
        blocks: [
          action({ verb: "effect.extend", turns: lit(2) }),
          action({ verb: "animation", sprite: "1204" }),
        ],
      },
    ],
  };

  it("generates 4 GML event files (Create_0 + Other_14 + Other_15 + Other_19)", () => {
    const events = generateDsl(entity);
    const filenames = events.map(e => e.filename);

    expect(filenames).toContainEqual(expect.stringContaining("Create_0"));
    expect(filenames).toContainEqual(expect.stringContaining("Other_14"));
    expect(filenames).toContainEqual(expect.stringContaining("Other_15"));
    expect(filenames).toContainEqual(expect.stringContaining("Other_19"));
    expect(events.length).toBe(4);
  });

  it("Other_15 uses with(target) and other.data with ref-transformed stage", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_15"))!.code;

    // statRecalc has withTarget: true
    expect(code).toContain("with (target)");
    expect(code).toContain("other.data");
    // stage → other.stage via ref transform
    expect(code).toContain('ds_map_replace(other.data, "Mainhand_Efficiency", other.stage * 4)');
    expect(code).toContain('ds_map_replace(other.data, "Hit_Chance", other.stage * 3)');
    expect(code).toContain('ds_map_replace(other.data, "FMB", other.stage * -3)');
  });

  it("Other_14 (onCallback) emits stage reduction + recalc", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_14"))!.code;

    expect(code).toContain("stage = stage - 2;");
    expect(code).toContain("event_user(5);");
  });

  it("Other_19 (onKill) emits duration change + animation", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_19"))!.code;

    expect(code).toContain("scr_modifer_duration_change(2);");
    expect(code).toContain("scr_guiAnimation_ext(x, y, 1204, 1, 1);");
  });
});


// ═══════════════════════════════════════════════════════════
// Skill kind — basic formula + single spawn
// ═══════════════════════════════════════════════════════════

describe("generateDsl: skill kind — single spawn", () => {
  const entity: DslEntity = {
    kind: "skill",
    name: "o_skill_fire_barrage",
    handlers: [
      {
        slot: "skill.formula",
        blocks: [
          action({ verb: "stat.formula", key: "Pyromancy_Damage", value: lit(25) }),
        ],
      },
      {
        slot: "skill.onCast",
        blocks: [
          { type: "spawn", pattern: { type: "single" }, spellRef: "o_spell_fire_barrage" },
        ],
      },
    ],
  };

  it("generates Other_17 with formula", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_17"))!.code;

    expect(code).toContain('ds_map_replace(data, "Pyromancy_Damage", 25)');
  });

  it("generates Other_10 with single spawn", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_10"))!.code;

    expect(code).toContain("instance_create_depth(target_x, target_y, 0, o_spell_fire_barrage)");
    expect(code).toContain("owner = other.owner;");
    expect(code).toContain("damage = other.damage;");
  });
});

// ═══════════════════════════════════════════════════════════
// Skill kind — grid spawn (flame_ring style)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: skill kind — grid spawn", () => {
  const entity: DslEntity = {
    kind: "skill",
    name: "o_skill_flame_ring",
    handlers: [
      {
        slot: "skill.onCast",
        blocks: [
          {
            type: "spawn",
            pattern: { type: "grid", radius: 1, center: "target", skipCenter: true, filter: "passable" },
            spellRef: "o_spell_flame_ring",
          },
        ],
      },
    ],
  };

  it("generates 3x3 grid loop with center skip and filter", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_10"))!.code;

    expect(code).toContain("for (var _gi = -1; _gi <= 1; _gi += 1)");
    expect(code).toContain("for (var _gj = -1; _gj <= 1; _gj += 1)");
    expect(code).toContain("if (_gi == 0 && _gj == 0)");
    expect(code).toContain("continue;");
    expect(code).toContain("scr_pat_prototype(_gx, _gy)");
    expect(code).toContain("instance_create_depth(_gx, _gy, 0, o_spell_flame_ring)");
    // Center uses target coords
    expect(code).toContain("var _cx = point.x;");
    expect(code).toContain("var _cy = point.y;");
  });
});

// ═══════════════════════════════════════════════════════════
// Skill kind — multi_bolt spawn (fire_barrage style)
// ═══════════════════════════════════════════════════════════

describe("generateDsl: skill kind — multi_bolt spawn", () => {
  const entity: DslEntity = {
    kind: "skill",
    name: "o_skill_fire_barrage_bolts",
    handlers: [
      {
        slot: "skill.onCast",
        blocks: [
          {
            type: "spawn",
            pattern: { type: "multi_bolt", count: ref("bolt_count") },
            spellRef: "o_spell_fire_bolt",
            inject: { range_bonus: lit(5) },
          },
        ],
      },
    ],
  };

  it("generates multi_bolt with count and inject", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_10"))!.code;

    expect(code).toContain("var _bolt_count = bolt_count;");
    expect(code).toContain("instance_create_depth(target_x, target_y, 0, o_spell_fire_bolt)");
    expect(code).toContain("count_of_bolts = _bolt_count;");
    expect(code).toContain("range_bonus = 5;");
  });
});

// ═══════════════════════════════════════════════════════════
// New actions — buff.invoke and effect.consume
// ═══════════════════════════════════════════════════════════

describe("generateDsl: new action verbs", () => {
  const buffInvokeEntity: DslEntity = {
    kind: "buff",
    name: "o_b_test_invoke",
    handlers: [
      {
        slot: "buff.onTick",
        blocks: [
          action({ verb: "buff.invoke", ref: "o_b_inner_buff" }),
        ],
      },
    ],
  };

  it("buff.invoke emits scr_skill_call_buff", () => {
    const events = generateDsl(buffInvokeEntity);
    const code = events.find(e => e.filename.includes("Other_10"))!.code;

    expect(code).toContain("scr_skill_call_buff(o_b_inner_buff, owner)");
  });

  const consumeEntity: DslEntity = {
    kind: "skill",
    name: "o_skill_incineration",
    handlers: [
      {
        slot: "skill.onCast",
        blocks: [
          action({ verb: "effect.consume", ref: "o_b_fire_debuff", target: "target", saveTo: "_fire_dur" }),
          {
            type: "spawn",
            pattern: { type: "grid", radius: 1, center: "target" },
            spellRef: "o_spell_incineration",
            inject: { amplified_duration: ref("_fire_dur") },
          },
        ],
      },
    ],
  };

  it("effect.consume emits buff lookup + duration save + destroy", () => {
    const events = generateDsl(consumeEntity);
    const code = events.find(e => e.filename.includes("Other_10"))!.code;

    expect(code).toContain("scr_instance_exists_in_list(o_b_fire_debuff, target.buffs)");
    expect(code).toContain("var _fire_dur = 0;");
    expect(code).toContain("_fire_dur = _consume_buff.duration;");
    expect(code).toContain("instance_destroy(_consume_buff);");
    // Then the grid spawn follows with inject
    expect(code).toContain("amplified_duration = _fire_dur;");
  });
});


// ═══════════════════════════════════════════════════════════
// Gap fills: passive.onDealDamage, buff_count, cooldown.randomReduce,
//            tile.create, weapon.attack("off")
// ═══════════════════════════════════════════════════════════

describe("generateDsl: passive.onDealDamage (flame_saturation)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_flame_saturation",
    handlers: [
      {
        slot: "passive.onDealDamage",
        blocks: [
          action({ verb: "stat.debuff", key: "Spells_Energy_Cost", value: lit(-10), duration: lit(3) }),
        ],
      },
    ],
  };

  it("generates Other_12 with is_open guard, no event_inherited", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_12"))!.code;

    expect(code).toContain("if (is_open)");
    expect(code).toContain("scr_temp_incr_atr");
    expect(code).not.toContain("event_inherited");
  });
});

describe("generateDsl: buff_count Expr (gloat pattern)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_gloat",
    handlers: [
      {
        slot: "passive.onPreAttack",
        blocks: [
          when({ pred: "weapon.is", type: "sword" }, [
            when(
              { pred: "expr", expr: binop(">", buff_count("o_debuff_bleeding", "target"), lit(0)) },
              [
                action({ verb: "stat.boost", key: "CRT", value: binop("*", lit(1.5), buff_count("o_debuff_bleeding", "target")), target: "owner" }),
              ],
            ),
          ]),
        ],
      },
    ],
  };

  it("emits scr_instance_in_list for buff counting", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_20"))!.code;

    expect(code).toContain("scr_instance_in_list(o_debuff_bleeding, target.buffs, false)");
  });
});

describe("generateDsl: cooldown.randomReduce (stamina_training pattern)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_stamina_training",
    handlers: [
      {
        slot: "passive.onCast",
        blocks: [
          when({ pred: "weapon.is", type: "sword" }, [
            action({ verb: "stat.temp", key: "MP_Restoration", value: lit(15), duration: lit(5), stacks: lit(4) }),
            action({ verb: "cooldown.randomReduce", skills: ["skill_cleave_ico", "skill_keeping_distance_ico", "skill_advance_ico"] }),
          ]),
        ],
      },
    ],
  };

  it("emits shuffle + loop + break pattern", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_13"))!.code;

    expect(code).toContain("skill_cleave_ico, skill_keeping_distance_ico, skill_advance_ico");
    expect(code).toContain("array_shuffle");
    expect(code).toContain("scr_get_value_Dmap(skill, \"KD\")");
    expect(code).toContain("scr_map_kd_decrease()");
    expect(code).toContain("_is_change_kd = true");
    expect(code).toContain("break;");
  });
});

describe("generateDsl: tile.create (magma_rain pattern)", () => {
  const entity: DslEntity = {
    kind: "aoe",
    name: "o_magma_rain_impact",

    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          action({
            verb: "tile.create",
            ref: "o_lava_tile",
            props: {
              duration: binop("+", ref("dur"), lit(1)),
              damage: binop("*", lit(4), binop("+", lit(1), binop("/", ref("owner.Pyromantic_Power"), lit(100)))),
            },
          }),
        ],
      },
    ],
  };

  it("emits instance_create_depth with owner and props", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_10"))!.code;

    expect(code).toContain("instance_create_depth(x, y, 0, o_lava_tile)");
    expect(code).toContain("owner = other.owner;");
    expect(code).toContain("duration = dur + 1;");
    expect(code).toContain("damage = 4 * (1 + owner.Pyromantic_Power / 100);");
  });
});

describe("generateDsl: weapon.attack off-hand (cleave pattern)", () => {
  const entity: DslEntity = {
    kind: "aoe",
    name: "o_cut_wave",

    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          action({ verb: "weapon.attack", type: "off" }),
        ],
      },
    ],
  };

  it("emits scr_skill_attack(\"off\") in with(owner) block", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_10"))!.code;

    expect(code).toContain("with (owner)");
    expect(code).toContain('scr_skill_attack("off")');
  });
});

// ── let + equip_ratio (care_blade pattern) ──────────────────

describe("generateDsl: let + equip_ratio (care_blade pattern)", () => {
  const action = (a: Action): Block => ({ type: "action", action: a });
  const when = (condition: Condition, then: Block[]): Block => ({ type: "if", condition, then });

  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_care_blade",
    handlers: [
      {
        slot: "passive.formula",
        blocks: [
          {
            type: "let",
            name: "_durability_ration",
            value: equip_ratio("main", "sword"),
            body: [
              when({ pred: "state.check", name: "_durability_ration", op: ">", value: lit(0.8) }, [
                action({ verb: "stat.formula", key: "Bleeding_Chance_Main", value: lit(7) }),
              ]),
            ],
          },
        ],
      },
    ],
  };

  it("emits var declaration initialized to 0 for equip_ratio", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_17"))!.code;
    expect(code).toContain("var _durability_ration = 0;");
  });

  it("emits with(o_inv_right_hand) for main slot", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_17"))!.code;
    expect(code).toContain("with (o_inv_right_hand)");
    expect(code).toContain("with (children)");
    expect(code).toContain('if (type == "sword")');
    expect(code).toContain('_durability_ration = scr_inv_atr("Duration") / scr_inv_atr("MaxDuration");');
  });

  it("emits with(o_inv_left_hand) for off slot", () => {
    const offEntity: DslEntity = {
      ...entity,
      handlers: [
        {
          slot: "passive.formula",
          blocks: [
            {
              type: "let",
              name: "_durability_ration",
              value: equip_ratio("off", "sword"),
              body: [],
            },
          ],
        },
      ],
    };
    const events = generateDsl(offEntity);
    const code = events.find(e => e.filename.includes("Other_17"))!.code;
    expect(code).toContain("with (o_inv_left_hand)");
  });

  it("emits body blocks after equip_ratio pattern", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_17"))!.code;
    expect(code).toContain("if (_durability_ration > 0.8)");
  });
});

// ── foreach_object (baptism_of_fire fire counting pattern) ──

describe("generateDsl: foreach_object + let (fire counting pattern)", () => {
  const action = (a: Action): Block => ({ type: "action", action: a });
  const when = (condition: Condition, then: Block[]): Block => ({ type: "if", condition, then });

  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_baptism_of_fire",
    handlers: [
      {
        slot: "passive.onTurnCalc",
        blocks: [
          {
            type: "let",
            name: "_fire_count",
            value: lit(0),
            body: [
              {
                type: "foreach_object",
                ref: "o_p_fire",
                body: [
                  {
                    type: "let",
                    name: "_distance",
                    value: call("scr_tile_distance", ref("id"), ref("_fo_owner")),
                    body: [
                      when({ pred: "state.check", name: "_distance", op: "<=", value: ref("_fo_owner.VSN") }, [
                        action({ verb: "state.increment", name: "_fire_count" }),
                        when({ pred: "state.check", name: "_distance", op: "<=", value: lit(1) }, [
                          action({ verb: "state.increment", name: "_fire_count" }),
                        ]),
                      ]),
                    ],
                  },
                ],
              },
              when({ pred: "state.check", name: "_fire_count", op: ">", value: lit(0) }, [
                action({ verb: "stat.formula", key: "Pyromantic_Power", value: binop("*", lit(2.5), ref("_fire_count")) }),
              ]),
            ],
          },
        ],
      },
    ],
  };

  it("emits _fo_owner save and with(ref) loop", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_16"))!.code;
    expect(code).toContain("var _fo_owner = owner;");
    expect(code).toContain("with (o_p_fire)");
  });

  it("emits let declarations inside body", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_16"))!.code;
    expect(code).toContain("var _distance = scr_tile_distance(id, _fo_owner);");
  });

  it("emits distance check and double increment for weighting", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_16"))!.code;
    expect(code).toContain("if (_distance <= _fo_owner.VSN)");
    expect(code).toContain("_fire_count++;");
    expect(code).toContain("if (_distance <= 1)");
  });

  it("emits final formula with fire count", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_16"))!.code;
    expect(code).toContain("if (_fire_count > 0)");
    expect(code).toContain('ds_map_replace(data, "Pyromantic_Power", 2.5 * _fire_count);');
  });

  it("let emits var keyword (not bare assignment)", () => {
    const events = generateDsl(entity);
    const code = events.find(e => e.filename.includes("Other_16"))!.code;
    expect(code).toContain("var _fire_count = 0;");
    // NOT: _fire_count = 0; (which state.set would generate)
    expect(code).not.toMatch(/^\s+_fire_count = 0;/m);
  });
});
