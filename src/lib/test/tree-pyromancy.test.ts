/**
 * Pyromancy tree — full entity replication tests.
 *
 * Defines DslEntity for every behavioral entity in the Pyromancy skill tree
 * and verifies codegen against datamine GML (functional equivalence).
 *
 * Entities (passives only — spell entities deferred pending GML reads):
 *   Passives (7): baptism_of_fire, flame_saturation, scorch,
 *                 feed_the_flames, safe_distance, excess_heat, pyromania
 */

import { describe, it, expect } from "vitest";
import { generateDsl } from "../codegen/generate-dsl";
import type { DslEntity, Block, Action, Condition } from "../schema/dsl";
import { lit, ref, binop, call, buff_count, cond } from "../schema/expr";
import type { Expr } from "../schema/expr";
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
// PYROMANCY PASSIVES
// ═════════════════════════════════════════════════════════════

// ── 1. baptism_of_fire — onCast + onTurnCalc ────────────────
//
// Other_13: save_counter = 6 (damage counter for tracking).
// Other_16: complex — Fire_Resistance +33 if no damage taken,
//   then enemy counting (dual path player/NPC), then fire tile
//   distance-weighted counting → Pyromantic_Power formula.
// Modeler covers: onCast (state.set) + onTurnCalc (partial via
//   foreach_object for fire counting).

describe("Pyromancy RT: baptism_of_fire full entity", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_baptism_of_fire",
    displayName: "Baptism of Fire",
    state: [
      { type: "counter", name: "save_counter", initial: 0 },
    ],
    handlers: [
      // Other_13: on cast, set damage counter
      {
        slot: "passive.onCast",
        blocks: [
          action({ verb: "state.set", name: "save_counter", value: lit(6) }),
        ],
      },
      // Other_16: turn calc — fire resistance + fire counting
      {
        slot: "passive.onTurnCalc",
        blocks: [
          // Fire_Resistance if no damage taken
          when(
            { pred: "state.check", name: "save_counter", op: "<=", value: lit(0) },
            [
              action({ verb: "stat.formula", key: "Fire_Resistance", value: lit(33) }),
            ],
          ),
          action({ verb: "state.decrement", name: "save_counter", min: 0 }),
          // Fire tile counting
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
                      when(
                        { pred: "state.check", name: "_distance", op: "<=", value: ref("_fo_owner.VSN") },
                        [
                          action({ verb: "state.increment", name: "_fire_count" }),
                          when(
                            { pred: "state.check", name: "_distance", op: "<=", value: lit(1) },
                            [action({ verb: "state.increment", name: "_fire_count" })],
                          ),
                        ],
                      ),
                    ],
                  },
                ],
              },
              when({ pred: "state.check", name: "_fire_count", op: ">", value: lit(0) }, [
                action({
                  verb: "stat.formula",
                  key: "Pyromantic_Power",
                  value: binop("*", lit(2.5), ref("_fire_count")),
                }),
              ]),
            ],
          },
        ],
      },
    ],
  };

  it("generates Create_0 + Other_13 + Other_16 (3 events)", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.filename)).toEqual([
      "gml_Object_o_pass_skill_baptism_of_fire_Create_0.gml",
      "gml_Object_o_pass_skill_baptism_of_fire_Other_13.gml",
      "gml_Object_o_pass_skill_baptism_of_fire_Other_16.gml",
    ]);
  });

  it("Create_0 initializes save_counter", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("save_counter = 0;");
  });

  it("Other_13 sets save_counter to 6", () => {
    const code = generateDsl(entity)[1].code;
    expect(code).toContain("save_counter = 6;");
    expect(code).toContain("if (is_open)");
  });

  it("Other_16 clears data and applies Fire_Resistance conditionally", () => {
    const code = generateDsl(entity)[2].code;
    expect(code).toContain("ds_map_clear(data)");
    expect(code).toContain("save_counter <= 0");
    expect(code).toContain('ds_map_replace(data, "Fire_Resistance", 33)');
  });

  it("Other_16 counts fires via foreach_object(o_p_fire)", () => {
    const code = generateDsl(entity)[2].code;
    expect(code).toContain("var _fo_owner = owner;");
    expect(code).toContain("with (o_p_fire)");
    expect(code).toContain("scr_tile_distance(id, _fo_owner)");
    expect(code).toContain("_fire_count++");
  });

  it("Other_16 applies Pyromantic_Power formula from fire count", () => {
    const code = generateDsl(entity)[2].code;
    expect(code).toContain('ds_map_replace(data, "Pyromantic_Power", 2.5 * _fire_count)');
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

// ── 2. flame_saturation — onDealDamage ──────────────────────
//
// Other_12: scr_temp_incr_atr("Spells_Energy_Cost", -10, 3, id, id)
//   Reduces spell energy cost by 10 for 3 turns on kill.

describe("Pyromancy RT: flame_saturation (onDealDamage)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_flame_saturation",
    displayName: "Flame Saturation",
    handlers: [
      {
        slot: "passive.onDealDamage",
        blocks: [
          action({
            verb: "stat.debuff",
            key: "Spells_Energy_Cost",
            value: lit(-10),
            duration: lit(3),
          }),
        ],
      },
    ],
  };

  it("generates Other_12 with is_open guard, no event_inherited", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe(
      "gml_Object_o_pass_skill_flame_saturation_Other_12.gml",
    );

    const code = events[0].code;
    expect(code).toContain("if (is_open)");
    expect(code).toContain("scr_temp_incr_atr");
    expect(code).toContain('"Spells_Energy_Cost"');
    expect(code).not.toContain("event_inherited");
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

// ── 3. scorch — onCast ──────────────────────────────────────
//
// Other_13: find enemies within 5 tiles, apply o_db_scorch (5950)
//   debuff with 8 duration, 4 stacks.
// Dual path: player uses scr_enemy_count_player(5, true) array,
//   NPC uses owner.target directly.
// We model the player path. NPC path noted as gap.

describe("Pyromancy RT: scorch (onCast)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_scorch",
    displayName: "Scorch",
    handlers: [
      {
        slot: "passive.onCast",
        blocks: [
          // Iterate nearby enemies and apply scorch debuff
          {
            type: "foreach_enemy",
            range: lit(5),
            body: [
              action({ verb: "effect.update", ref: "5950", target: "target", duration: lit(8), maxStacks: lit(4) }),
            ],
          },
        ],
      },
    ],
  };

  it("generates Other_13 with enemy iteration and effect apply", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    const code = events[0].code;
    expect(code).toContain("scr_enemy_count_player(5");
    expect(code).toContain("scr_effect_update(5950");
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

// ── 4. feed_the_flames — onCast ─────────────────────────────
//
// Other_13: checks if target has fire debuff (5856),
//   extends its duration by 1, applies Fire_Resistance -5 for 3 turns.

describe("Pyromancy RT: feed_the_flames (onCast)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_feed_the_flames",
    displayName: "Feed the Flames",
    handlers: [
      {
        slot: "passive.onCast",
        blocks: [
          when({ pred: "has.buff", ref: "5856", target: "target" }, [
            action({ verb: "effect.extend", turns: lit(1) }),
            action({
              verb: "stat.debuff",
              key: "Fire_Resistance",
              value: lit(-5),
              duration: lit(3),
              source: "self",
              target: "target",
            }),
          ]),
        ],
      },
    ],
  };

  it("generates Other_13 with fire debuff check", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    const code = events[0].code;
    expect(code).toContain("scr_instance_exists_in_list(5856, target.buffs)");
    expect(code).toContain("scr_modifer_duration_change(1)");
    expect(code).toContain("scr_temp_incr_atr");
    expect(code).toContain('"Fire_Resistance"');
  });

  it("has is_open guard from onCast slot", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("if (is_open)");
    expect(code).toMatch(/^event_inherited\(\);/);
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

// ── 5. safe_distance — onTurnCalc ───────────────────────────
//
// Other_16: count enemies within 5 tiles → Pyromantic_Power and
//   Miracle_Chance formulas.
// Uses nearby.enemyCount condition which emits with(owner) block.

describe("Pyromancy RT: safe_distance (onTurnCalc)", () => {
  const nearbyCount5: Expr = { t: "nearby_count", range: lit(5) };

  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_safe_distance",
    displayName: "Safe Distance",
    handlers: [
      {
        slot: "passive.onTurnCalc",
        blocks: [
          when({ pred: "nearby.enemyCount", op: ">", value: lit(0) }, [
            action({
              verb: "stat.formula",
              key: "Pyromantic_Power",
              value: binop("*", lit(5), nearbyCount5),
            }),
            action({
              verb: "stat.formula",
              key: "Miracle_Chance",
              value: binop("*", lit(3), nearbyCount5),
            }),
          ]),
        ],
      },
    ],
  };

  it("generates Other_16 with enemy count formulas", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toMatch(/^event_inherited\(\);/);
    expect(code).toContain("if (is_open)");
    expect(code).toContain("with (owner)");
    expect(code).toContain("scr_enemy_count_player(VSN)");
    expect(code).toContain('ds_map_replace(data, "Pyromantic_Power", 5 * scr_enemy_count_player(5))');
    expect(code).toContain('ds_map_replace(data, "Miracle_Chance", 3 * scr_enemy_count_player(5))');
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

// ── 6. excess_heat — onCast + onTurnCalc ────────────────────
//
// Other_13: on kill, increment counter (max 3), apply Pyromantic_Power.
// Other_16: reset is_next_turn flag (for per-turn tracking).
// Uses StateVar: save_counter (counter), is_next_turn (flag).

describe("Pyromancy RT: excess_heat (onCast + onTurnCalc)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_excess_heat",
    displayName: "Excess Heat",
    state: [
      { type: "counter", name: "save_counter", initial: 0 },
      { type: "flag", name: "is_next_turn", initial: true },
    ],
    handlers: [
      // Other_13: on kill, increment counter up to 3
      {
        slot: "passive.onCast",
        blocks: [
          // Only on kill — check via is_next_turn pattern
          when({ pred: "state.check", name: "is_next_turn", op: "==", value: lit(true) }, [
            action({ verb: "state.set", name: "is_next_turn", value: lit(false) }),
            action({ verb: "state.increment", name: "save_counter", max: lit(3) }),
            action({ verb: "stat.formula", key: "Pyromantic_Power", value: binop("*", ref("save_counter"), lit(20)) }),
          ]),
        ],
      },
      // Other_16: reset flag each turn
      {
        slot: "passive.onTurnCalc",
        blocks: [
          action({ verb: "state.set", name: "is_next_turn", value: lit(true) }),
        ],
      },
    ],
  };

  it("generates Create_0 + Other_13 + Other_16 (3 events)", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.filename)).toEqual([
      "gml_Object_o_pass_skill_excess_heat_Create_0.gml",
      "gml_Object_o_pass_skill_excess_heat_Other_13.gml",
      "gml_Object_o_pass_skill_excess_heat_Other_16.gml",
    ]);
  });

  it("Create_0 initializes both state vars", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("save_counter = 0;");
    expect(code).toContain("is_next_turn = true;");
  });

  it("Other_13 guards on is_next_turn flag and increments counter", () => {
    const code = generateDsl(entity)[1].code;
    expect(code).toContain("is_next_turn == true");
    expect(code).toContain("is_next_turn = false;");
    expect(code).toContain("save_counter = min(save_counter + 1, 3);");
  });

  it("Other_13 applies Pyromantic_Power formula from counter", () => {
    const code = generateDsl(entity)[1].code;
    expect(code).toContain('ds_map_replace(data, "Pyromantic_Power", save_counter * 20)');
  });

  it("Other_16 resets is_next_turn flag", () => {
    const code = generateDsl(entity)[2].code;
    expect(code).toContain("is_next_turn = true;");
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

// ── 7. pyromania — onTurnCalc ───────────────────────────────
//
// Other_16: count burning enemies (those with fire debuff 5856),
//   then MP_Restoration, Miscast, CD_Reduction formulas.
// Dual-path player/NPC for enemy finding (we model player path).
// Uses foreach iteration + has.buff check on each enemy.

describe("Pyromancy RT: pyromania (onTurnCalc)", () => {
  const entity: DslEntity = {
    kind: "passive",
    name: "o_pass_skill_pyromania",
    displayName: "Pyromania",
    handlers: [
      {
        slot: "passive.onTurnCalc",
        blocks: [
          {
            type: "let",
            name: "_burning_count",
            value: lit(0),
            body: [
              // Player path: count enemies with fire debuff in range
              {
                type: "foreach_enemy",
                range: ref("owner.VSN"),
                body: [
                  when({ pred: "has.buff", ref: "5856", target: "target" }, [
                    action({ verb: "state.increment", name: "_burning_count" }),
                  ]),
                ],
              },
              when({ pred: "state.check", name: "_burning_count", op: ">", value: lit(0) }, [
                action({
                  verb: "stat.formula",
                  key: "MP_Restoration",
                  value: binop("*", lit(20), ref("_burning_count")),
                }),
                action({
                  verb: "stat.formula",
                  key: "Miscast_Chance",
                  value: binop("*", lit(-10), ref("_burning_count")),
                }),
                action({
                  verb: "stat.formula",
                  key: "CD_Reduction",
                  value: binop("*", lit(-10), ref("_burning_count")),
                }),
              ]),
            ],
          },
        ],
      },
    ],
  };

  it("generates Other_16 for onTurnCalc", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe(
      "gml_Object_o_pass_skill_pyromania_Other_16.gml",
    );
  });

  it("has is_open guard and event_inherited at start", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toMatch(/^event_inherited\(\);/);
    expect(code).toContain("if (is_open)");
  });

  it("counts burning enemies via scr_instance_exists_in_list", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_enemy_count_player(owner.VSN");
    expect(code).toContain("scr_instance_exists_in_list(5856, target.buffs)");
    expect(code).toContain("_burning_count++");
  });

  it("applies MP_Restoration, Miscast, CD_Reduction formulas", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain('ds_map_replace(data, "MP_Restoration", 20 * _burning_count)');
    expect(code).toContain('ds_map_replace(data, "Miscast_Chance", -10 * _burning_count)');
    expect(code).toContain('ds_map_replace(data, "CD_Reduction", -10 * _burning_count)');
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
// PYROMANCY SPELLS
// ═════════════════════════════════════════════════════════════

// ── 8. fire_barrage — shell spell (Other_10) ────────────────
//
// Datamine Other_10: event_user(1) → damage init, Fire_Damage formula,
//   fire debuff (5856) check → ×1.5 multiplier, event_inherited(),
//   post-damage: call feed_the_flames(6498) + excess_heat.
// Shell type — onHit = Other_10.

describe("Pyromancy RT: fire_barrage shell (onHit)", () => {
  const entity: DslEntity = {
    kind: "shell",
    name: "o_fire_barrage",
    displayName: "Fire Barrage",
    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          // preamble: shell damage init
          action({ verb: "spell.trigger", event: 1 }),
          // damage formula with owner fallback
          when(
            { pred: "expr", expr: call("instance_exists", ref("owner")) },
            [action({ verb: "damage.calc", damageType: "Fire", amount: binop("*", lit(7), binop("+", lit(1), binop("/", ref("owner.Pyromantic_Power"), lit(100)))) })],
            [action({ verb: "damage.calc", damageType: "Fire", amount: lit(8) })],
          ),
          // fire debuff multiplier
          when(
            { pred: "and", conditions: [
              { pred: "expr", expr: ref("target") },
              { pred: "expr", expr: call("instance_exists", ref("target")) },
            ]},
            [
              when({ pred: "target.is", check: "enemy" }, [
                when({ pred: "has.buff", ref: "5856", target: "target" }, [
                  action({ verb: "damage.multiply", damageType: "Fire", factor: lit(1.5) }),
                ]),
              ]),
            ],
          ),
          // base class damage resolve
          { type: "event_inherited" },
          // post-damage: passive dispatch + excess_heat
          when(
            { pred: "and", conditions: [
              { pred: "expr", expr: call("instance_exists", ref("target")) },
              { pred: "not", condition: { pred: "expr", expr: ref("is_shield_block") } },
            ]},
            [
              when({ pred: "target.is", check: "unit" }, [
                when(
                  { pred: "stat.compare", key: "HP", target: "target", op: ">", value: lit(0) },
                  [action({ verb: "passive.dispatch", ref: "6498", caller: "owner", target: "target" })],
                ),
                action({ verb: "dispatch.handler", ref: "o_pass_skill_excess_heat", event: 3 }),
              ]),
            ],
          ),
        ],
      },
    ],
  };

  it("generates Other_10 for shell spell base", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_fire_barrage_Other_10.gml");
  });

  it("has fire damage formula with Pyromantic_Power scaling", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("Fire_Damage = 7 * (1 + owner.Pyromantic_Power / 100)");
  });

  it("checks fire debuff (5856) for 1.5x multiplier", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_instance_exists_in_list(5856, target.buffs)");
    expect(code).toContain("Fire_Damage *= 1.5");
  });

  it("calls feed_the_flames passive and excess_heat post-damage", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_skill_call_passive(6498, owner, target)");
    expect(code).toContain("with (o_pass_skill_excess_heat)");
  });

  it("event_inherited has slot annotation", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("event_inherited(); // base: damage resolve");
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

// ── 9. flame_ring_impact — spellimpact (Other_11) ───────────
//
// Datamine Other_11: is_created guard, target init from xx/yy,
//   Fire_Resistance debuff, Fire_Damage = 14*(1+Pyro/100),
//   event_inherited(), scr_skill_damage(), fire chance with
//   Magic+Pyro scaling, Pyromantic_Power +15 for 3 turns to owner,
//   excess_heat call.
// Spellimpact type — onHit = Other_11.

describe("Pyromancy RT: flame_ring_impact spellimpact (onHit)", () => {
  const entity: DslEntity = {
    kind: "impact",
    name: "o_flame_ring_impact",
    displayName: "Flame Ring Impact",

    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          when(
            { pred: "and", conditions: [
              { pred: "not", condition: { pred: "expr", expr: ref("is_created") } },
              { pred: "expr", expr: call("instance_exists", ref("owner")) },
            ]},
            [
              // spellimpact init
              action({ verb: "state.set", name: "is_created", value: lit(true) }),
              action({ verb: "target.fromTile" }),
              // crit-scaled duration → Fire_Resistance debuff
              {
                type: "let",
                name: "dur",
                value: cond(ref("is_crit"), binop("*", lit(10), call("max", lit(1), binop("/", ref("owner.Miracle_Power"), lit(100)))), lit(10)),
                body: [
                  action({
                    verb: "stat.debuff",
                    key: "Fire_Resistance",
                    value: call("math_round", binop("/", binop("*", lit(-5), binop("+", ref("owner.Magic_Power"), ref("owner.Pyromantic_Power"))), lit(100))),
                    duration: ref("dur"),
                    source: "target",
                    target: "target",
                  }),
                ],
              },
              // damage formula
              action({ verb: "damage.calc", damageType: "Fire", amount: binop("*", lit(14), binop("+", lit(1), binop("/", ref("owner.Pyromantic_Power"), lit(100)))) }),
              // base damage resolve
              { type: "event_inherited" },
              // resolve damage
              action({ verb: "damage.deal" }),
              // fire chance with crit-scaled duration
              action({
                verb: "effect.chance",
                ref: "5856",
                chance: binop("/", binop("*", lit(40), binop("+", ref("owner.Magic_Power"), ref("owner.Pyromantic_Power"))), lit(100)),
                duration: binop("*", call("choose", lit(2), lit(3)), cond(ref("is_crit"), call("max", lit(1), binop("/", ref("owner.Miracle_Power"), lit(100))), lit(1))),
              }),
              // buff owner Pyromantic_Power +15 for 3 turns
              action({ verb: "stat.debuff", key: "Pyromantic_Power", value: lit(15), duration: lit(3), source: "owner", target: "owner" }),
              // excess_heat dispatch
              action({ verb: "dispatch.handler", ref: "o_pass_skill_excess_heat", event: 3 }),
            ],
          ),
        ],
      },
    ],
  };

  it("generates Other_11 for spellimpact spell base", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe(
      "gml_Object_o_flame_ring_impact_Other_11.gml",
    );
  });

  it("applies Fire_Resistance debuff scaled by Magic+Pyro", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain('scr_temp_incr_atr("Fire_Resistance"');
    expect(code).toContain("owner.Magic_Power + owner.Pyromantic_Power");
  });

  it("has 14× Pyro damage formula and scr_skill_damage", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("Fire_Damage = 14 * (1 + owner.Pyromantic_Power / 100)");
    expect(code).toContain("scr_skill_damage(target)");
  });

  it("applies fire debuff (5856) on chance and buffs owner Pyromantic_Power", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_effect_create(5856");
    expect(code).toContain('scr_temp_incr_atr("Pyromantic_Power", 15, 3, owner, owner)');
  });

  it("event_inherited has slot annotation", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("event_inherited(); // base: damage resolve");
  });

  it("dispatches excess_heat via dispatch.handler", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("with (o_pass_skill_excess_heat)");
    expect(code).toContain("event_user(3)");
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

// ── 10. flame_wave — shell spell (Other_10) ─────────────────
//
// Datamine Other_10: scr_damage_init(), Fire_Damage = 15*(1+Pyro/100),
//   event_inherited(), creates o_flamewave_spellimpact fire zones,
//   excess_heat call, CD reduction for pyromancy (5786) on unit hit,
//   mana drain (scr_restore_mp × -2), 25% fire tile on empty tile.
// Shell type — onHit = Other_10.

describe("Pyromancy RT: flame_wave shell (onHit)", () => {
  const entity: DslEntity = {
    kind: "shell",
    name: "o_flame_wave",
    displayName: "Flame Wave",
    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          // preamble: damage init
          action({ verb: "damage.init" }),
          // guard: owner + target exist
          when(
            { pred: "and", conditions: [
              { pred: "expr", expr: call("instance_exists", ref("owner")) },
              { pred: "expr", expr: call("instance_exists", ref("target")) },
            ]},
            [
              // damage formula
              action({ verb: "damage.calc", damageType: "Fire", amount: binop("*", lit(15), binop("+", lit(1), binop("/", ref("owner.Pyromantic_Power"), lit(100)))) }),
              // base: damage resolve
              { type: "event_inherited" },
              // spellimpact creation (custom synchronization logic — stays raw)
              {
                type: "raw_gml",
                code: [
                  "if (instance_exists(o_player))",
                  "{",
                  "    if (!disable)",
                  "    {",
                  "        var _x = target.x + random_range(-4, 4);",
                  "        var _y = target.y + random_range(-4, 4);",
                  "        with (instance_create_depth(_x, _y, 0, o_flamewave_spellimpact))",
                  "        {",
                  "            scr_skill_destroy_carpet();",
                  "            angle = other.angle;",
                  "            owner = other.owner;",
                  "            sprite_index = s_firewall;",
                  "            image_angle = random_range(-15, 15);",
                  "            var _id = id;",
                  "            with (o_flamewave_spellimpact)",
                  "            {",
                  "                if (owner == _id.owner && is_execute)",
                  "                {",
                  "                    _id.is_execute = true;",
                  "                    _id.skip_turn = false;",
                  "                    break;",
                  "                }",
                  "            }",
                  "        }",
                ].join("\n"),
              },
              // excess_heat dispatch
              action({ verb: "dispatch.handler", ref: "o_pass_skill_excess_heat", event: 3 }),
              // unit hit → CD reduction + mana drain; non-unit → fire tile
              {
                type: "raw_gml",
                code: [
                  "        if (target.object_index != o_skill_aoe_zone && target.object_index != o_attacked_target)",
                  "        {",
                  "            if (object_is_ancestor(target.object_index, o_unit))",
                  "            {",
                  "                if (is_player(main_owner))",
                  "                {",
                  "                    scr_skill_category_change_KD(5786, 1);",
                  "                }",
                  "                else",
                  "                {",
                  '                    scr_skill_category_change_KD_enemy(main_owner, -1, "pyromancy");',
                  "                }",
                  "            }",
                  "            with (target)",
                  "            {",
                  "                scr_restore_mp(id, -other.damage * 2);",
                  "            }",
                  "        }",
                  "        else if (scr_chance_value(25))",
                  "        {",
                  "            scr_create_fire_on_tile(target.x, target.y, owner);",
                  "        }",
                  "    }",
                  "}",
                ].join("\n"),
              },
            ],
          ),
        ],
      },
    ],
  };

  it("generates Other_10 for shell spell base", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_flame_wave_Other_10.gml");
  });

  it("has 15× Pyro damage formula", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("Fire_Damage = 15 * (1 + owner.Pyromantic_Power / 100)");
  });

  it("creates flamewave_spellimpact fire zones", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("o_flamewave_spellimpact");
    expect(code).toContain("scr_skill_destroy_carpet()");
  });

  it("reduces pyromancy CD on unit hit and drains mana", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_skill_category_change_KD(5786, 1)");
    expect(code).toContain("scr_restore_mp(id, -other.damage * 2)");
  });

  it("has 25% fire tile on non-unit hit", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_chance_value(25)");
    expect(code).toContain("scr_create_fire_on_tile");
  });

  it("event_inherited has slot annotation", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("event_inherited(); // base: damage resolve");
  });

  it("dispatches excess_heat via dispatch.handler", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("with (o_pass_skill_excess_heat)");
    expect(code).toContain("event_user(3)");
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

// ── 11. magma_rain — aoe spell (Other_10) ───────────────────
//
// Datamine Other_10: scr_damage_init(), damage passthrough to
//   o_magma_rain_impact — delegates actual damage to impact object.
// AOE type — onHit = Other_10.
// DSL: spawn.impact pattern handles scr_damage_init + damage save/zero + guard.

describe("Pyromancy RT: magma_rain aoe (onHit)", () => {
  const entity: DslEntity = {
    kind: "aoe",
    name: "o_magma_rain",
    displayName: "Magma Rain",

    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          {
            type: "spawn",
            pattern: { type: "impact" },
            spellRef: "o_magma_rain_impact",
            inject: {
              angle: ref("other.angle"),
              blend: call("make_colour_rgb", lit(231), lit(137), lit(22)),
              image_angle: call("random_range", lit(-15), lit(15)),
            },
          },
        ],
      },
    ],
  };

  it("generates Other_10 for aoe spell base", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_magma_rain_Other_10.gml");
  });

  it("delegates damage to o_magma_rain_impact via spawn.impact", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_damage_init()");
    expect(code).toContain("var _dmg = damage");
    expect(code).toContain("damage = 0");
    expect(code).toContain("o_magma_rain_impact");
    expect(code).toContain("damage = _dmg");
  });

  it("passes through owner/target/name/is_crit + custom inject", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("owner = other.owner");
    expect(code).toContain("target = other.target");
    expect(code).toContain("name = other.name");
    expect(code).toContain("is_crit = other.is_crit");
    expect(code).toContain("angle = other.angle");
    expect(code).toContain("blend = make_colour_rgb(231, 137, 22)");
    expect(code).toContain("image_angle = random_range(-15, 15)");
  });

  it("has instance_exists + disable guard", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("if (instance_exists(owner))");
    expect(code).toContain("if (!disable)");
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

// ── 12. lava_tile — tile entity (onHit = Other_11) ──────────
//
// Datamine Other_11: previous_target tracking for stacking chance,
//   Fire_Resistance -5 debuff, fire chance based on target resistance,
//   Fire_Damage = damage (DoT from magma_rain), bodypart targeting.

describe("Pyromancy RT: lava_tile tile (onHit)", () => {
  const entity: DslEntity = {
    kind: "tile",
    name: "o_lava_tile",
    displayName: "Lava Tile",
    handlers: [
      {
        slot: "tile.onHit",
        guards: ["ownerExists", "notExecute"],
        blocks: [
          // stacking chance logic
          when(
            { pred: "same.target" },
            [
              action({ verb: "state.set", name: "chance", value: binop("*", ref("chance"), lit(1.05)) }),
            ],
            [
              action({ verb: "state.set", name: "previous_target", value: ref("target") }),
              action({ verb: "state.set", name: "chance", value: binop("*", lit(4), binop("-", lit(1), binop("/", ref("target.Fire_Resistance"), lit(100)))) }),
            ],
          ),
          // unit check: debuff + fire chance
          when(
            { pred: "target.is", check: "unit" },
            [
              action({ verb: "stat.debuff", key: "Fire_Resistance", value: lit(-5), duration: lit(7), source: "target", target: "target" }),
              action({ verb: "effect.chance", ref: "5856", chance: ref("chance"), duration: call("random_range", lit(2), lit(3)), target: "target", source: "owner" }),
            ],
          ),
          // set damage + bodypart
          action({ verb: "damage.calc", damageType: "Fire", amount: ref("damage") }),
          action({ verb: "damage.bodypart", parts: ["rlegs", "legs"] }),
          // base tile damage resolve
          { type: "event_inherited" },
        ],
      },
    ],
  };

  it("generates Other_11 for tile onHit", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_lava_tile_Other_11.gml");
  });

  it("has ownerExists + notExecute guards", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("if (!instance_exists(owner))");
    expect(code).toContain("if (is_execute)");
    expect(code).toContain("exit;");
  });

  it("tracks previous_target for stacking fire chance", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("target == _prev_target");
    expect(code).toContain("chance = chance * 1.05");
  });

  it("applies Fire_Resistance debuff and fire effect", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain('scr_temp_incr_atr("Fire_Resistance", -5, 7');
    expect(code).toContain("scr_effect_create(5856");
  });

  it("uses damage from magma_rain and targets legs", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("Fire_Damage = damage");
    expect(code).toContain('Bodypart_Target = choose("rlegs", "legs")');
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

// ── 13. melting_ray — shell spell (Other_10 + Other_11) ─────
//
// Datamine Other_10: just event_user(1) (damage init).
// Datamine Other_11: Bresenham beam pierce — iterates line from
//   owner to target, damages each unit (6×Pyro), fire chance per
//   unit, tracks enemy count, creates 3×3 endpoint o_melting_ray_impact.
// Shell type — onHit = Other_10, ext1 = Other_11.

describe("Pyromancy RT: melting_ray shell (onHit + ext1)", () => {
  const entity: DslEntity = {
    kind: "shell",
    name: "o_melting_ray",
    displayName: "Melting Ray",
    handlers: [
      {
        slot: "spell.onHit",
        blocks: [
          action({ verb: "spell.trigger", event: 1 }),
        ],
      },
      {
        slot: "spell.ext1",
        blocks: [
          {
            type: "beam.pierce",
            perHit: [
              // fire debuff on chance (beam target = _inst via ref transform)
              action({
                verb: "effect.chance",
                ref: "5856",
                chance: binop("*",
                  binop("/", binop("*", lit(14), binop("+", ref("owner.Magic_Power"), ref("owner.Pyromantic_Power"))), lit(100)),
                  binop("-", lit(1), binop("/", ref("target.Fire_Resistance"), lit(100))),
                ),
                duration: binop("*", call("irandom_range", lit(2), lit(3)), cond(ref("is_crit"), call("max", lit(1), binop("/", ref("owner.Miracle_Power"), lit(100))), lit(1))),
                target: "target",
                source: "owner",
              }),
              // damage calc + deal (target → _inst in beam context)
              action({ verb: "damage.calc", damageType: "Fire", amount: binop("*", lit(6), binop("+", lit(1), binop("/", ref("owner.Pyromantic_Power"), lit(100)))) }),
              action({ verb: "damage.deal", target: "target" }),
            ],
            endpoint: [
              // fire on tile + explosion hole at endpoint (water filter)
              when(
                { pred: "water.filter", target: "target" },
                [
                  action({ verb: "tile.fire", target: "target" }),
                  { type: "raw_gml", code: "instance_create_depth(target.x, target.y, 0, o_explosion_hole);" },
                ],
              ),
              {
                type: "spawn",
                pattern: {
                  type: "grid",
                  radius: 1,
                  center: "target",
                  filter: "passable_water",
                },
                spellRef: "o_melting_ray_impact",
                inject: {
                  enemy_count: ref("_enemy_count"),
                },
              },
            ],
          },
        ],
      },
    ],
  };

  it("generates Other_10 + Other_11 (2 events)", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(2);
    expect(events.map((e) => e.filename)).toEqual([
      "gml_Object_o_melting_ray_Other_10.gml",
      "gml_Object_o_melting_ray_Other_11.gml",
    ]);
  });

  it("Other_10 is just damage init", () => {
    const code = generateDsl(entity)[0].code;
    expect(normalize(code)).toBe("event_user(1);");
  });

  it("Other_11 uses Bresenham beam pierce logic", () => {
    const code = generateDsl(entity)[1].code;
    expect(code).toContain("scr_bresenhams_line_get_list");
    expect(code).toContain("Fire_Damage = 6 * (1 + owner.Pyromantic_Power / 100)");
    expect(code).toContain("scr_skill_damage(_inst)");
  });

  it("Other_11 tracks enemy count and spawns 3×3 endpoint impacts", () => {
    const code = generateDsl(entity)[1].code;
    expect(code).toContain("_enemy_count++");
    expect(code).toContain("o_melting_ray_impact");
    expect(code).toContain("enemy_count = _enemy_count");
  });

  it("Other_11 applies fire debuff along beam path", () => {
    const code = generateDsl(entity)[1].code;
    expect(code).toContain("scr_effect_create(5856");
    expect(code).toContain("_inst.Fire_Resistance");
  });

  it("Other_11 creates fire on tile and explosion hole at endpoint", () => {
    const code = generateDsl(entity)[1].code;
    expect(code).toContain("scr_create_fire_on_tile(target.x, target.y, owner)");
    expect(code).toContain("o_explosion_hole");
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

// ── 14. melting_ray_impact — spellimpact (Other_11) ─────────
//
// Datamine Other_11: endpoint explosion — damage scaled by enemy
//   count from beam pierce (1 + 0.2 × enemy_count multiplier),
//   Fire_Damage = 10*(1+Pyro/100), excess_heat call.

describe("Pyromancy RT: melting_ray_impact spellimpact (onHit)", () => {
  const entity: DslEntity = {
    kind: "impact",
    name: "o_melting_ray_impact",
    displayName: "Melting Ray Impact",

    handlers: [
      {
        slot: "spell.onHit",
        guards: ["playerExists"],
        blocks: [
          // base damage resolve
          { type: "event_inherited" },
          // damage scaled by enemy_count from beam pierce
          {
            type: "let",
            name: "_sec_damage",
            value: binop("+", lit(1), binop("*", lit(0.2), ref("enemy_count"))),
            body: [
              action({ verb: "damage.calc", damageType: "Fire", amount: binop("*", binop("*", lit(10), binop("+", lit(1), binop("/", ref("owner.Pyromantic_Power"), lit(100)))), ref("_sec_damage")) }),
            ],
          },
          // resolve damage
          action({ verb: "damage.deal" }),
          // excess_heat dispatch
          action({
            verb: "dispatch.handler",
            ref: "o_pass_skill_excess_heat",
            event: 3,
          }),
        ],
      },
    ],
  };

  it("generates Other_11 for spellimpact spell base", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe(
      "gml_Object_o_melting_ray_impact_Other_11.gml",
    );
  });

  it("scales damage by enemy_count from beam pierce via let + damage.calc", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("var _sec_damage = 1 + 0.2 * enemy_count");
    expect(code).toContain("Fire_Damage = 10 * (1 + owner.Pyromantic_Power / 100) * _sec_damage");
  });

  it("calls excess_heat after damage via dispatch.handler", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_skill_damage(target)");
    expect(code).toContain("with (o_pass_skill_excess_heat)");
    expect(code).toContain("event_user(3)");
  });

  it("event_inherited has slot annotation", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("event_inherited(); // base: damage resolve");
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

// ── 15. incineration_birth — birth spell (onSpawn = Other_10) ─────
//
// Datamine birth Other_10: consumes fire debuff (5856) on target,
//   damage = 10*(1+Pyro/100)*(1+0.3*fire_duration), creates 3×3
//   grid of o_incineration_impact with damage + chance_add.
// Modeled as birth (onSpawn = Other_10).
// Player path only.
// DSL: effect.consume + let + spawn.grid(centerInject/edgeInject/centerBlocks/edgeBlocks)

describe("Pyromancy RT: incineration_birth birth (onSpawn)", () => {
  const entity: DslEntity = {
    kind: "birth",
    name: "o_incineration_birth",
    displayName: "Incineration Birth",

    handlers: [
      {
        slot: "birth.onSpawn",
        guards: ["notExecute", "playerExists", "pointExists"],
        blocks: [
          {
            type: "action",
            action: {
              verb: "effect.consume",
              ref: "5856",
              target: "point",
              saveTo: "dur",
            },
          },
          {
            type: "let",
            name: "dmg",
            value: binop("*",
              binop("*",
                lit(10),
                binop("+", lit(1), binop("/", ref("owner.Pyromantic_Power"), lit(100))),
              ),
              binop("+", lit(1), binop("*", lit(0.3), ref("dur"))),
            ),
            body: [
              // audio + execute flag
              action({ verb: "sound", asset: "choose(1983, 1984)", scope: "owner" }),
              action({ verb: "state.set", name: "is_execute", value: lit(true) }),
              {
                type: "spawn",
                pattern: {
                  type: "grid",
                  radius: 1,
                  center: "target",
                  filter: "passable",
                  centerInject: {
                    always_visible: lit(true),
                  },
                  centerBlocks: [
                    action({ verb: "raw_gml", code: "instance_create_depth(x, y, 0, o_explosion_hole);" }),
                    action({ verb: "raw_gml", code: "scr_create_fire_on_tile(x, y, owner);" }),
                    action({ verb: "raw_gml", code: "scr_set_lt();" }),
                  ],
                  edgeInject: {
                    visible: lit(false),
                  },
                  edgeBlocks: [
                    action({ verb: "raw_gml", code: "scr_light_off();" }),
                  ],
                },
                spellRef: "o_incineration_impact",
                inject: {
                  damage: ref("dmg"),
                },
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
    expect(events[0].filename).toBe(
      "gml_Object_o_incineration_birth_Other_10.gml",
    );
  });

  it("has notExecute + playerExists + pointExists guards", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("if (is_execute)");
    expect(code).toContain("if (!instance_exists(o_player))");
    expect(code).toContain("if (!instance_exists(point))");
    expect(code).toContain("exit;");
  });

  it("consumes fire debuff (5856) via effect.consume", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_instance_exists_in_list(5856, point.buffs)");
    expect(code).toContain("dur = _consume_buff.duration");
    expect(code).toContain("instance_destroy(_consume_buff)");
  });

  it("scales damage by fire duration: 10*(1+Pyro)*(1+0.3*dur)", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("owner.Pyromantic_Power / 100");
    expect(code).toContain("0.3 * dur");
    expect(code).toContain("var dmg =");
  });

  it("spawns 3×3 grid of o_incineration_impact with passable filter", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("o_incineration_impact");
    expect(code).toContain("damage = dmg");
    expect(code).toContain("scr_pat_prototype");
  });

  it("differentiates center vs edge tiles", () => {
    const code = generateDsl(entity)[0].code;
    // Edge: visible=false, light off
    expect(code).toContain("visible = false");
    expect(code).toContain("scr_light_off()");
    // Center: always_visible, explosion hole, fire, light
    expect(code).toContain("always_visible = true");
    expect(code).toContain("o_explosion_hole");
    expect(code).toContain("scr_create_fire_on_tile");
    expect(code).toContain("scr_set_lt()");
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

// ── 16. inferno — aoe spell (Other_10) ──────────────────────
//
// Datamine Other_10: scr_damage_init(), damage = 10*(1+Pyro/100),
//   creates o_inferno_tile with duration scaling, excess_heat call,
//   counts same-owner inferno instances for scr_allturn (turn advance).
// AOE type — onHit = Other_10.

describe("Pyromancy RT: inferno aoe (onHit)", () => {
  const entity: DslEntity = {
    kind: "aoe",
    name: "o_inferno",
    displayName: "Inferno",

    handlers: [
      {
        slot: "spell.onHit",
        guards: ["playerExists"],
        blocks: [
          // preamble
          action({ verb: "damage.init" }),
          // damage formula (generic, passed to tile)
          action({ verb: "damage.calc", amount: binop("*", lit(10), binop("+", lit(1), binop("/", ref("owner.Pyromantic_Power"), lit(100)))) }),
          // guarded tile creation + dispatch + turn advance
          when(
            { pred: "and", conditions: [
              { pred: "expr", expr: call("instance_exists", ref("target")) },
              { pred: "expr", expr: call("instance_exists", ref("owner")) },
              { pred: "not", condition: { pred: "expr", expr: ref("disable") } },
            ]},
            [
              // create tile on non-water tiles
              when(
                { pred: "water.filter" },
                [
                  action({ verb: "tile.create", ref: "o_inferno_tile", durationScale: true, props: { damage: ref("damage") } }),
                ],
              ),
              // excess_heat dispatch
              action({ verb: "dispatch.handler", ref: "o_pass_skill_excess_heat", event: 3 }),
              // first-instance turn advance
              action({ verb: "turn.advance" }),
            ],
          ),
        ],
      },
    ],
  };

  it("generates Other_10 for aoe spell base", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_inferno_Other_10.gml");
  });

  it("has playerExists guard at handler level", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("if (!instance_exists(o_player))");
    expect(code).toContain("exit;");
  });

  it("has 10× Pyro damage formula via damage.calc", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("damage = 10 * (1 + owner.Pyromantic_Power / 100)");
  });

  it("guards with instance+owner+disable checks", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("instance_exists(target)");
    expect(code).toContain("instance_exists(owner)");
    expect(code).toContain("!(disable)");
  });

  it("creates o_inferno_tile with water filter and duration scaling", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("scr_water_filter(x, y, x, y)");
    expect(code).toContain("o_inferno_tile");
    expect(code).toContain("scr_skill_get_duration(duration, owner)");
  });

  it("counts same-owner instances for turn advancement", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("main_owner == other.main_owner");
    expect(code).toContain("scr_allturn()");
  });

  it("dispatches excess_heat via dispatch.handler", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("with (o_pass_skill_excess_heat)");
    expect(code).toContain("event_user(3)");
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

// ── 17. inferno_tile — tile entity (onHit = Other_11) ───────
//
// Datamine Other_11: damage scaling with last_enemy_count
//   (1 + 0.15 × count), counts enemies on ALL same-owner tiles,
//   shares count across all inferno_tiles, bodypart legs targeting.

describe("Pyromancy RT: inferno_tile tile (onHit)", () => {
  const entity: DslEntity = {
    kind: "tile",
    name: "o_inferno_tile",
    displayName: "Inferno Tile",
    handlers: [
      {
        slot: "tile.onHit",
        guards: ["notExecute", "ownerExists"],
        blocks: [
          // damage scaling + counting
          {
            type: "raw_gml",
            code: [
              "var _sec_damage = 1 + (0.15 * last_enemy_count);",
              "Fire_Damage = damage * _sec_damage;",
              "last_enemy_count = 0;",
              "var count = 0;",
              "with (o_inferno_tile)",
              "{",
              "    if (owner == other.owner)",
              "    {",
              "        var _inst = scr_tile_get_instance(x, y, 0, 0);",
              "        if (_inst)",
              "        {",
              "            if (instance_exists(_inst))",
              "            {",
              "                if (object_is_ancestor(_inst.object_index, o_enemy) || object_is_ancestor(_inst.object_index, o_player))",
              "                {",
              "                    count++;",
              "                }",
              "            }",
              "        }",
              "    }",
              "}",
              "with (o_inferno_tile)",
              "{",
              "    if (owner == other.owner)",
              "    {",
              "        last_enemy_count = count;",
              "    }",
              "}",
            ].join("\n"),
          },
          // bodypart targeting
          action({ verb: "damage.bodypart", parts: ["rlegs", "legs"] }),
          // base tile damage resolve
          { type: "event_inherited" },
          // post-resolve
          { type: "raw_gml", code: "first_move = false;" },
        ],
      },
    ],
  };

  it("generates Other_11 for tile onHit", () => {
    const events = generateDsl(entity);
    expect(events).toHaveLength(1);
    expect(events[0].filename).toBe("gml_Object_o_inferno_tile_Other_11.gml");
  });

  it("has notExecute + ownerExists guards", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("if (is_execute)");
    expect(code).toContain("if (!instance_exists(owner))");
    expect(code).toContain("exit;");
  });

  it("scales damage by enemy count (1 + 0.15 × last_enemy_count)", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("1 + (0.15 * last_enemy_count)");
    expect(code).toContain("Fire_Damage = damage * _sec_damage");
  });

  it("counts enemies across all same-owner inferno tiles", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("with (o_inferno_tile)");
    expect(code).toContain("owner == other.owner");
    expect(code).toContain("last_enemy_count = count");
  });

  it("targets legs bodypart", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain('Bodypart_Target = choose("rlegs", "legs")');
  });

  it("event_inherited has tile annotation", () => {
    const code = generateDsl(entity)[0].code;
    expect(code).toContain("event_inherited(); // base: tile damage resolve");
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
