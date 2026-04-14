import { describe, it, expect } from "vitest";
import { generateSkill, generateCsvRow, generateBuff } from "../codegen";
import { generateCsx, skillObjectDefs, buffObjectDefs, buildProjectInjection } from "../codegen";
import { assignTiers, computeLayout, buildTreeCreation, buildTierInits, genSkillTreeCreation } from "../codegen";
import type { CsxSkillInjection, CsxSkillTreeRegistration, CsxTierInit } from "../codegen";
import type { CsxSkillTreeCreation } from "../codegen/generate-skill-tree";
import { parseSkillFile, parseBuffFile, parseSkillTreeFile } from "../schema";
import type { SkillFile, EffectBlock, BuffFile, SkillTreeFile, ProjectData } from "../schema";
import { lit, ref, binop } from "../schema/expr";
import { createActiveSkill, createSkillTree } from "../schema/defaults";
import { cleaveFixture } from "./cleave-fixture";
import { swipeFixture } from "./swipe-fixture";
import { darkboltFixture } from "./darkbolt-fixture";
import { steelFeastFixture } from "./steel-feast-fixture";
import { adaptabilityFixture } from "./adaptability-fixture";
import { lastEffortFixture } from "./last-effort-fixture";

// ── Helpers ─────────────────────────────────────────────────

function getEvent(fixture: Parameters<typeof generateSkill>[0], filename: string) {
  const results = generateSkill(fixture);
  const event = results.find((r) => r.filename === filename);
  if (!event) throw new Error(`${filename} not generated`);
  return event.code;
}

// ── Schema validation ───────────────────────────────────────

describe("schema validation", () => {
  it("cleave fixture passes Zod validation", () => {
    const result = parseSkillFile(cleaveFixture);
    expect(result.success).toBe(true);
  });

  it("swipe fixture passes Zod validation", () => {
    const result = parseSkillFile(swipeFixture);
    expect(result.success).toBe(true);
  });
});

// ── Cleave codegen ──────────────────────────────────────────

describe("cleave codegen", () => {
  it("Other_17: 3 formulas with attribute scaling", () => {
    expect(getEvent(cleaveFixture, "gml_Object_o_skill_cleave_Other_17.gml")).toBe(
      [
        "if (instance_exists(owner))",
        "{",
        '    ds_map_replace(data, "Bodypart_Damage", 15 + 2 * owner.AGL);',
        '    ds_map_replace(data, "Bleeding_Chance", 35 + 2 * owner.STR);',
        '    ds_map_replace(data, "CTA", 0.75 * owner.PRC);',
        "}",
        "event_inherited();",
      ].join("\n"),
    );
  });

  it("Other_13: inherited", () => {
    expect(getEvent(cleaveFixture, "gml_Object_o_skill_cleave_Other_13.gml")).toBe(
      "event_inherited();",
    );
  });
});

// ── Swipe codegen (full chain) ──────────────────────────────

describe("swipe codegen", () => {
  it("Other_17: Knockback_Chance formula", () => {
    expect(getEvent(swipeFixture, "gml_Object_o_skill_swipe_Other_17.gml")).toBe(
      [
        "if (instance_exists(owner))",
        "{",
        '    ds_map_replace(data, "Knockback_Chance", 80 + 2 * owner.STR);',
        "}",
        "event_inherited();",
      ].join("\n"),
    );
  });

  it("spell Create_0: damage init + cast_frame + sound", () => {
    expect(getEvent(swipeFixture, "gml_Object_o_swipe_Create_0.gml")).toBe(
      [
        "event_inherited();",
        "scr_damage_init();",
        "scr_light_off();",
        "scr_set_lt();",
        "is_execute = false;",
        "cast_frame = 2;",
        "speed = 0;",
        "image_speed = 1;",
        "image_xscale = 0;",
        "destroy_on_cast_frame = false;",
        "alarm[10] = 1;",
        "scr_audio_play_at(1925);",
      ].join("\n"),
    );
  });

  it("birth Create_0: spell reference", () => {
    expect(getEvent(swipeFixture, "gml_Object_o_swipe_birth_Create_0.gml")).toBe(
      [
        "event_inherited();",
        "scr_light_off();",
        "is_flying = true;",
        "spell = o_swipe;",
      ].join("\n"),
    );
  });

  it("spell Other_10: weapon_attack with hit animation + impact", () => {
    expect(getEvent(swipeFixture, "gml_Object_o_swipe_Other_10.gml")).toBe(
      [
        "if (!instance_exists(owner))",
        "{",
        "    exit;",
        "}",
        "var hit = 0;",
        "if (target.object_index != o_skill_aoe_zone)",
        "{",
        "    with (owner)",
        "    {",
        '        hit = scr_skill_attack("2hsword");',
        "        if (hit)",
        "        {",
        "            with (other.target)",
        "            {",
        "                with (scr_guiAnimation(1750, 1, 1, 0))",
        "                {",
        "                    scr_set_lt();",
        "                }",
        "            }",
        "        }",
        "    }",
        "    if (hit)",
        "    {",
        "        scr_skill_create_impact(target.x, target.y);",
        "    }",
        "}",
      ].join("\n"),
    );
  });

  it("spell Destroy_0: allturn", () => {
    expect(getEvent(swipeFixture, "gml_Object_o_swipe_Destroy_0.gml")).toBe(
      [
        "if (is_player(owner))",
        "{",
        "    scr_allturn();",
        "}",
      ].join("\n"),
    );
  });

  it("generates 8 files total", () => {
    const results = generateSkill(swipeFixture);
    expect(results).toHaveLength(8);
  });
});

// ── CSV codegen ─────────────────────────────────────────────

describe("csv codegen", () => {
  it("Cleave CSV row matches datamine", () => {
    const skill = cleaveFixture.data.skill;
    if (skill.type !== "active") throw new Error("expected active");

    const row = generateCsvRow("Cleave", "o_cut_wave_birth", skill.csv);

    // Ground truth from datamine skills_stat_csv.json
    const expected = [
      "Cleave", "o_cut_wave_birth", "Target Area", "1", "8", "10",
      "0", "0", "1", "3", "0", "normal", "", "skill", "0",
      "s_cleavecast_", "sword", "0", "", "weapon", "0", "0",
      "1", "", "", "", "", "", "",
    ];

    expect(row).toEqual(expected);
  });

  it("generates 29 columns", () => {
    const skill = cleaveFixture.data.skill;
    if (skill.type !== "active") throw new Error("expected active");
    const row = generateCsvRow("Cleave", "o_cut_wave_birth", skill.csv);
    expect(row).toHaveLength(29);
  });
});

// ── Darkbolt codegen (magic damage validation) ──────────────

describe("darkbolt schema", () => {
  it("fixture passes Zod validation", () => {
    const result = parseSkillFile(darkboltFixture);
    expect(result.success).toBe(true);
  });
});

describe("darkbolt csv", () => {
  it("CSV row matches datamine", () => {
    const skill = darkboltFixture.data.skill;
    if (skill.type !== "active") throw new Error("expected active");

    const row = generateCsvRow("Darkbolt", "o_darkball_birth", skill.csv);

    // Ground truth from datamine skills_stat_csv.json
    const expected = [
      "Darkbolt", "o_darkball_birth", "Target Object", "6", "3", "13",
      "0", "0", "0", "0", "0", "normal", "", "spell", "1",
      "", "necromancy", "0", "", "", "13", "66",
      "", "", "", "", "1", "", "",
    ];

    expect(row).toEqual(expected);
  });
});

describe("darkbolt codegen", () => {
  it("Other_17: magic scaling formulas", () => {
    expect(getEvent(darkboltFixture, "gml_Object_o_skill_darkbolt_Other_17.gml")).toBe(
      [
        "if (instance_exists(owner))",
        "{",
        '    ds_map_replace(data, "Hit_Chance", 75 + 1.5 * owner.PRC);',
        '    ds_map_replace(data, "Unholy_Damage", 9 * owner.Magic_Power / 100);',
        "}",
        "event_inherited();",
      ].join("\n"),
    );
  });

  it("spell Other_10: magic_damage with Unholy", () => {
    const code = getEvent(darkboltFixture, "gml_Object_o_darkbolt_Other_10.gml");
    expect(code).toContain("Unholy_Damage = 9;");
    expect(code).toContain("scr_skill_damage();");
  });

  it("generates 8 files total", () => {
    const results = generateSkill(darkboltFixture);
    expect(results).toHaveLength(8);
  });
});

// ── Effect codegen (isolated) ───────────────────────────────

/** Build a minimal SkillFile with the given effects in spell.effects */
function makeEffectFixture(effects: EffectBlock[]): SkillFile {
  const file = createActiveSkill("test");
  const skill = file.data.skill;
  if (skill.type !== "active") throw new Error("unreachable");
  skill.spell.effects = effects;
  return file;
}

/** Extract the Other_10 code from a fixture */
function getOther10(fixture: SkillFile): string {
  return getEvent(fixture, "gml_Object_o_test_Other_10.gml");
}

describe("effect codegen: knockback", () => {
  it("generates scr_cast_knockback", () => {
    const code = getOther10(makeEffectFixture([{ kind: "knockback" }]));
    expect(code).toContain("scr_cast_knockback(owner, target);");
  });
});

describe("effect codegen: chance_effect", () => {
  it("generates chance var + resistance check + effect create", () => {
    const code = getOther10(
      makeEffectFixture([{ kind: "chance_effect", chance: lit(30), resistance: "Knockback_Resistance", effect: "o_db_stagger", duration: lit(2) }]),
    );
    expect(code).toContain("var _chance = 30;");
    expect(code).toContain(
      "if (scr_chance_value(_chance - target.Knockback_Resistance))",
    );
    expect(code).toContain("scr_effect_create(o_db_stagger, 2, target, owner);");
  });

  it("supports expr-based chance", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "chance_effect", chance: binop("+", lit(20), binop("*", lit(3), ref("owner.STR"))), resistance: "Knockback_Resistance", effect: "o_db_daze", duration: lit(3) },
      ]),
    );
    expect(code).toContain("var _chance = 20 + 3 * owner.STR;");
  });

  it("omits resistance check when no resistance specified", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "chance_effect", chance: lit(50), effect: "o_db_stagger", duration: lit(2) },
      ]),
    );
    expect(code).toContain("if (scr_chance_value(50))");
    expect(code).toContain("scr_effect_create(o_db_stagger, 2, target, owner);");
  });

  it("supports owner target", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "chance_effect", chance: lit(100), effect: "o_b_focus", duration: lit(5), target: "owner" },
      ]),
    );
    expect(code).toContain("scr_effect_create(o_b_focus, 5, owner, owner);");
  });
});

describe("effect codegen: bleed_check", () => {
  it("generates with(target) block with body resistance + bleedChange", () => {
    const code = getOther10(
      makeEffectFixture([{ kind: "bleed_check", chance: lit(25) }]),
    );
    expect(code).toContain("var _bleed_chance = 25;");
    expect(code).toContain("with (target)");
    expect(code).toContain("object_is_ancestor(object_index, o_unit)");
    expect(code).toContain("scr_get_body_resistance(id, Body_Part)");
    expect(code).toContain("scr_chance_value(_bleed_chance - _resistance)");
    expect(code).toContain("scr_bleedChange(id, Body_Part, irandom_range(2, 6), _resistance);");
  });
});

describe("effect codegen: magic_damage", () => {
  it("generates damage assignments + scr_skill_damage()", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "magic_damage", damages: { Fire: lit(50), Shock: lit(30) } },
      ]),
    );
    expect(code).toContain("Fire_Damage = 50;");
    expect(code).toContain("Shock_Damage = 30;");
    expect(code).toContain("scr_skill_damage();");
  });

  it("uses expr for damage values", () => {
    const code = getOther10(
      makeEffectFixture([
        {
          kind: "magic_damage",
          damages: { Arcane: binop("*", lit(10), ref("owner.Magic_Power")) },
        },
      ]),
    );
    expect(code).toContain("Arcane_Damage = 10 * owner.Magic_Power;");
  });

  it("skips undefined damage types", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "magic_damage", damages: { Fire: lit(40) } },
      ]),
    );
    expect(code).not.toContain("Shock_Damage");
    expect(code).not.toContain("Arcane_Damage");
    expect(code).toContain("Fire_Damage = 40;");
  });
});

describe("effect codegen: apply_buff", () => {
  it("generates scr_effect_create with duration", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "apply_buff", buffRef: "o_b_test_buff", duration: lit(3) },
      ]),
    );
    expect(code).toContain(
      "scr_effect_create(o_b_test_buff, 3, target, owner);",
    );
  });

  it("includes stage when provided", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "apply_buff", buffRef: "o_b_adrenaline", duration: lit(5), stage: lit(2) },
      ]),
    );
    expect(code).toContain(
      "scr_effect_create(o_b_adrenaline, 5, target, owner, 2);",
    );
  });
});

describe("effect codegen: custom", () => {
  it("emits raw GML lines", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "custom", gml: "// custom logic\ndo_something();" },
      ]),
    );
    expect(code).toContain("// custom logic");
    expect(code).toContain("do_something();");
  });
});

describe("effect codegen: temp_stat_mod", () => {
  it("generates scr_temp_incr_atr with target=target (default)", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "temp_stat_mod", stat: "FMB", value: lit(25), duration: lit(2) },
      ]),
    );
    expect(code).toContain('scr_temp_incr_atr("FMB", 25, 2, target, target);');
  });

  it("generates with target=owner", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "temp_stat_mod", stat: "Electromantic_Power", value: lit(10), duration: lit(120), target: "owner" },
      ]),
    );
    expect(code).toContain('scr_temp_incr_atr("Electromantic_Power", 10, 120, owner, owner);');
  });

  it("generates with hidden flag", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "temp_stat_mod", stat: "Block_Recovery", value: ref("owner.STR"), duration: lit(3), target: "owner", hidden: true },
      ]),
    );
    expect(code).toContain('scr_temp_incr_atr("Block_Recovery", owner.STR, 3, owner, owner, true);');
  });

  it("generates with expr value", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "temp_stat_mod", stat: "CRT", value: binop("*", lit(0.3), ref("_hp")), duration: lit(1) },
      ]),
    );
    expect(code).toContain('scr_temp_incr_atr("CRT", 0.3 * _hp, 1, target, target);');
  });
});

describe("effect codegen: self_damage", () => {
  it("generates scr_pure_damage", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "self_damage", amount: lit(15) },
      ]),
    );
    expect(code).toContain("scr_pure_damage(_id, id, 15);");
  });

  it("generates with expr amount", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "self_damage", amount: binop("*", lit(0.1), ref("owner.max_hp")) },
      ]),
    );
    expect(code).toContain("scr_pure_damage(_id, id, 0.1 * owner.max_hp);");
  });
});

describe("effect codegen: mp_drain", () => {
  it("generates scr_restore_mp targeting owner (default)", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "mp_drain", amount: lit(5) },
      ]),
    );
    expect(code).toContain("scr_restore_mp(owner, 5);");
  });

  it("generates scr_restore_mp targeting target", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "mp_drain", amount: lit(10), target: "target" },
      ]),
    );
    expect(code).toContain("scr_restore_mp(target, 10);");
  });

  it("generates with expr amount", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "mp_drain", amount: binop("*", lit(0.05), ref("owner.max_mp")) },
      ]),
    );
    expect(code).toContain("scr_restore_mp(owner, 0.05 * owner.max_mp);");
  });
});

describe("effect routing: mixed weapon + non-weapon", () => {
  it("weapon_attack + knockback both appear in output", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "weapon_attack", weaponType: "sword" },
        { kind: "knockback" },
      ]),
    );
    expect(code).toContain('scr_skill_attack("sword")');
    expect(code).toContain("scr_cast_knockback(owner, target);");
  });

  it("weapon_attack + chance_effect both appear", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "weapon_attack", weaponType: "mace" },
        { kind: "chance_effect", chance: lit(50), resistance: "Knockback_Resistance", effect: "o_db_stagger", duration: lit(2) },
      ]),
    );
    expect(code).toContain('scr_skill_attack("mace")');
    expect(code).toContain("var _chance = 50;");
    expect(code).toContain("scr_effect_create(o_db_stagger, 2, target, owner);");
  });

  it("non-weapon effects indented inside AoE guard when weapons present", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "weapon_attack", weaponType: "axe" },
        { kind: "knockback" },
      ]),
    );
    // knockback should be indented (inside if block)
    const lines = code.split("\n");
    const kbLine = lines.find((l) => l.includes("scr_cast_knockback"));
    expect(kbLine).toBeDefined();
    expect(kbLine!.startsWith("    ")).toBe(true);
  });

  it("non-weapon effects not indented when no weapons", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "knockback" },
        { kind: "chance_effect", chance: lit(40), effect: "o_db_stagger", duration: lit(2) },
      ]),
    );
    const lines = code.split("\n");
    const kbLine = lines.find((l) => l.includes("scr_cast_knockback"));
    expect(kbLine).toBeDefined();
    expect(kbLine!.startsWith("    ")).toBe(false);
  });

  it("multiple non-weapon effects all generated", () => {
    const code = getOther10(
      makeEffectFixture([
        { kind: "knockback" },
        { kind: "chance_effect", chance: lit(30), effect: "o_db_stagger", duration: lit(2) },
        { kind: "bleed_check", chance: lit(20) },
      ]),
    );
    expect(code).toContain("scr_cast_knockback(owner, target);");
    expect(code).toContain("scr_chance_value(30)");
    expect(code).toContain("var _bleed_chance = 20;");
  });
});

// ── Buff schema validation ──────────────────────────────────

describe("buff schema validation", () => {
  it("steel_feast fixture passes Zod validation", () => {
    const result = parseBuffFile(steelFeastFixture);
    expect(result.success).toBe(true);
  });
});

// ── Buff codegen ────────────────────────────────────────────

function getBuffEvent(fixture: BuffFile, filename: string) {
  const results = generateBuff(fixture);
  const event = results.find((r) => r.filename === filename);
  if (!event) throw new Error(`${filename} not generated`);
  return event.code;
}

describe("steel_feast buff codegen", () => {
  it("Create_0: stance setup with weapon type", () => {
    const code = getBuffEvent(steelFeastFixture, "gml_Object_o_b_steel_feast_Create_0.gml");
    expect(code).toContain("event_inherited();");
    expect(code).toContain("scr_buff_atr();");
    expect(code).toContain("stack = 1;");
    expect(code).toContain("max_stage = 4;");
    expect(code).toContain("buff_snd = 1206;");
    expect(code).toContain("max_duration = 10;");
    expect(code).toContain('weapon = "2hsword";');
  });

  it("Other_15: clearDataMap uses ds_map_clear + ds_map_add", () => {
    const code = getBuffEvent(steelFeastFixture, "gml_Object_o_b_steel_feast_Other_15.gml");
    expect(code).toBe(
      [
        "event_inherited();",
        "with (target)",
        "{",
        "    ds_map_clear(other.data);",
        '    ds_map_add(other.data, "Hit_Chance", 5 * other.stage);',
        '    ds_map_add(other.data, "CRT", 3 * other.stage);',
        '    ds_map_add(other.data, "CTA", 5 * other.stage);',
        '    ds_map_add(other.data, "FMB", -4 * other.stage);',
        "}",
      ].join("\n"),
    );
  });

  it("generates all files (Create_0 + Other_15 + Other_14 + 3 customEvents)", () => {
    const results = generateBuff(steelFeastFixture);
    expect(results).toHaveLength(6);
    expect(results.map((r) => r.filename)).toEqual([
      "gml_Object_o_b_steel_feast_Create_0.gml",
      "gml_Object_o_b_steel_feast_Other_15.gml",
      "gml_Object_o_b_steel_feast_Other_14.gml",
      "gml_Object_o_b_steel_feast_Other_20.gml",
      "gml_Object_o_b_steel_feast_Other_21.gml",
      "gml_Object_o_b_steel_feast_Alarm_2.gml",
    ]);
  });

  it("Other_14 auto-generated: stage increment", () => {
    const code = getBuffEvent(steelFeastFixture, "gml_Object_o_b_steel_feast_Other_14.gml");
    expect(code).toBe("stage++;\nevent_inherited();");
  });

  it("Other_20 custom event: attack counter + stagger", () => {
    const code = getBuffEvent(steelFeastFixture, "gml_Object_o_b_steel_feast_Other_20.gml");
    expect(code).toContain("attack_count++");
    expect(code).toContain("Stagger_Chance = 100");
  });

  it("Alarm_2 custom event: stage reset", () => {
    const code = getBuffEvent(steelFeastFixture, "gml_Object_o_b_steel_feast_Alarm_2.gml");
    expect(code).toContain("stage = 1;");
    expect(code).toContain("event_inherited();");
  });
});

describe("buff codegen edge cases", () => {
  it("buff without clearDataMap uses ds_map_replace (default)", () => {
    const simpleBuff: BuffFile = {
      $schema: "skillforge-buff",
      version: 1,
      data: {
        meta: { name: "simple_buff", displayName: "Simple", description: "" },
        buff: {
          buffParent: "o_buff_stage",
          maxDuration: 5,
          maxStage: 3,
          stack: 0,
          behaviors: [{ kind: "stage_scaling_stat", stat: "CRT", expr: binop("*", lit(3), ref("stage")) }],
        },
      },
    };
    const code = getBuffEvent(simpleBuff, "gml_Object_o_b_simple_buff_Other_15.gml");
    expect(code).toContain('ds_map_replace(other.data, "CRT", 3 * other.stage);');
    expect(code).not.toContain("ds_map_clear");
  });

  it("buff with no stat modifiers generates only Create_0", () => {
    const emptyBuff: BuffFile = {
      $schema: "skillforge-buff",
      version: 1,
      data: {
        meta: { name: "test_buff", displayName: "Test", description: "" },
        buff: {
          buffParent: "o_buff_maneuver",
          maxDuration: 5,
          maxStage: 1,
          stack: 0,
          behaviors: [],
        },
      },
    };
    const results = generateBuff(emptyBuff);
    expect(results).toHaveLength(1);
    expect(results[0].filename).toBe("gml_Object_o_b_test_buff_Create_0.gml");
  });

  it("buff with custom events generates extra files", () => {
    const customBuff: BuffFile = {
      $schema: "skillforge-buff",
      version: 1,
      data: {
        meta: { name: "custom_buff", displayName: "Custom", description: "" },
        buff: {
          buffParent: "o_buff_stage",
          maxDuration: 10,
          maxStage: 3,
          stack: 1,
          behaviors: [{ kind: "stage_scaling_stat", stat: "DMG", expr: binop("*", lit(2), ref("stage")) }],
          customEvents: {
            Alarm_2: "stage = 1;\nevent_inherited();",
          },
        },
      },
    };
    const results = generateBuff(customBuff);
    expect(results).toHaveLength(4);
    const alarmEvent = results.find((r) => r.filename.includes("Alarm_2"));
    expect(alarmEvent).toBeDefined();
    expect(alarmEvent!.code).toBe("stage = 1;\nevent_inherited();");
  });

  it("useBuffAtr=false omits scr_buff_atr() from Create_0", () => {
    const metaBuff: BuffFile = {
      $schema: "skillforge-buff",
      version: 1,
      data: {
        meta: { name: "meta_buff", displayName: "Meta", description: "" },
        buff: {
          buffParent: "o_invisible_buff",
          maxDuration: -1,
          maxStage: 1,
          stack: 0,
          useBuffAtr: false,
          behaviors: [],
        },
      },
    };
    const code = getBuffEvent(metaBuff, "gml_Object_o_b_meta_buff_Create_0.gml");
    expect(code).toContain("event_inherited();");
    expect(code).not.toContain("scr_buff_atr()");
  });

  it("haveDuration=false emits have_duration = false", () => {
    const permaBuff: BuffFile = {
      $schema: "skillforge-buff",
      version: 1,
      data: {
        meta: { name: "perma_buff", displayName: "Perma", description: "" },
        buff: {
          buffParent: "o_invisible_buff",
          maxDuration: -1,
          maxStage: 1,
          stack: 0,
          useBuffAtr: false,
          haveDuration: false,
          canSave: false,
          behaviors: [],
        },
      },
    };
    const code = getBuffEvent(permaBuff, "gml_Object_o_b_perma_buff_Create_0.gml");
    expect(code).toContain("have_duration = false;");
    expect(code).toContain("can_save = false;");
    expect(code).not.toContain("scr_buff_atr()");
  });

  it("extraCreateVars emits arbitrary assignments in Create_0", () => {
    const atrBuff: BuffFile = {
      $schema: "skillforge-buff",
      version: 1,
      data: {
        meta: { name: "atr_buff", displayName: "Atr", description: "" },
        buff: {
          buffParent: "o_buff",
          maxDuration: 5,
          maxStage: 1,
          stack: 0,
          extraCreateVars: { atr: "-4", param: "-4" },
          behaviors: [],
        },
      },
    };
    const code = getBuffEvent(atrBuff, "gml_Object_o_b_atr_buff_Create_0.gml");
    expect(code).toContain("atr = -4;");
    expect(code).toContain("param = -4;");
    // Should still have scr_buff_atr by default
    expect(code).toContain("scr_buff_atr();");
  });
});

// ── Passive skill codegen ───────────────────────────────────

describe("passive schema validation", () => {
  it("adaptability fixture passes Zod validation", () => {
    const result = parseSkillFile(adaptabilityFixture);
    expect(result.success).toBe(true);
  });

  it("last_effort fixture passes Zod validation", () => {
    const result = parseSkillFile(lastEffortFixture);
    expect(result.success).toBe(true);
  });
});

describe("adaptability passive codegen", () => {
  it("Create_0: event_inherited + scr_skill_atr", () => {
    const code = getEvent(adaptabilityFixture, "gml_Object_o_pass_skill_adaptability_Create_0.gml");
    expect(code).toBe(
      [
        "event_inherited();",
        'scr_skill_atr("adaptability");',
      ].join("\n"),
    );
  });

  it("Other_17: is_open guard + ds_map_replace formulas", () => {
    const code = getEvent(adaptabilityFixture, "gml_Object_o_pass_skill_adaptability_Other_17.gml");
    expect(code).toBe(
      [
        "if (is_open)",
        "{",
        '    ds_map_replace(data, "Max_HP", 10);',
        '    ds_map_replace(data, "Max_MP", 10);',
        "}",
        "event_inherited();",
      ].join("\n"),
    );
  });

  it("generates exactly 2 events (Create_0 + Other_17)", () => {
    const results = generateSkill(adaptabilityFixture);
    expect(results).toHaveLength(2);
    expect(results.map((r) => r.filename)).toEqual([
      "gml_Object_o_pass_skill_adaptability_Create_0.gml",
      "gml_Object_o_pass_skill_adaptability_Other_17.gml",
    ]);
  });
});

describe("last_effort passive codegen", () => {
  it("Create_0: unlock + weapon + tier_to_open placeholder", () => {
    const code = getEvent(lastEffortFixture, "gml_Object_o_pass_skill_last_effort_Create_0.gml");
    expect(code).toContain("event_inherited();");
    expect(code).toContain('scr_skill_atr("last_effort");');
    expect(code).toContain('attributes_names_to_open = ["STR"];');
    expect(code).toContain("attributes_value_to_open = 15;");
    expect(code).toContain("level_to_open = 3;");
    expect(code).toContain("tier_to_open = /*");
    expect(code).toContain('weapon = "sword";');
  });

  it("Create_0 with treeName resolves tier_to_open", () => {
    const results = generateSkill(lastEffortFixture, "combat_mastery");
    const create = results.find((r) => r.filename.endsWith("Create_0.gml"))!;
    expect(create.code).toContain("tier_to_open = global.combat_mastery_tier1;");
    expect(create.code).not.toContain("/*");
  });

  it("Other_17: custom statRecalc override (not formula-based)", () => {
    const code = getEvent(lastEffortFixture, "gml_Object_o_pass_skill_last_effort_Other_17.gml");
    expect(code).toContain("scr_percent_hp(owner)");
    expect(code).toContain('ds_map_replace(data, "Crit_Chance", 15)');
    expect(code).toContain("event_inherited();");
    // Should NOT contain is_open guard (that's in the custom GML itself)
    expect(code.startsWith("if (is_open)")).toBe(true);
  });

  it("Other_19: on-kill hook present", () => {
    const code = getEvent(lastEffortFixture, "gml_Object_o_pass_skill_last_effort_Other_19.gml");
    expect(code).toContain("scr_restore_mp(owner, 5)");
  });

  it("generates 4 events (Create_0 + Other_17 + Other_19, no Other_13/20)", () => {
    const results = generateSkill(lastEffortFixture);
    const filenames = results.map((r) => r.filename);
    expect(filenames).toContain("gml_Object_o_pass_skill_last_effort_Create_0.gml");
    expect(filenames).toContain("gml_Object_o_pass_skill_last_effort_Other_17.gml");
    expect(filenames).toContain("gml_Object_o_pass_skill_last_effort_Other_19.gml");
    expect(filenames).not.toContain("gml_Object_o_pass_skill_last_effort_Other_13.gml");
    expect(filenames).not.toContain("gml_Object_o_pass_skill_last_effort_Other_20.gml");
    expect(results).toHaveLength(3);
  });
});

describe("passive skillObjectDefs", () => {
  it("adaptability: single object (o_pass_skill, parent o_skill_passive)", () => {
    const defs = skillObjectDefs(adaptabilityFixture);
    expect(defs).toHaveLength(1);
    expect(defs[0]).toEqual({
      name: "o_pass_skill_adaptability",
      parent: "o_skill_passive",
      spriteName: undefined,
    });
  });

  it("last_effort with spriteName", () => {
    const file: SkillFile = {
      ...lastEffortFixture,
      data: {
        ...lastEffortFixture.data,
        skill: {
          ...lastEffortFixture.data.skill,
          spriteName: "s_skills_last_effort",
        },
      },
    };
    const defs = skillObjectDefs(file);
    expect(defs[0].spriteName).toBe("s_skills_last_effort");
  });
});

describe("passive empty formulas + no events", () => {
  it("Other_17: event_inherited() when no formulas and no custom recalc", () => {
    const emptyPassive: SkillFile = {
      $schema: "skillforge",
      version: 1,
      data: {
        meta: { name: "empty_passive", displayName: "Empty Passive", description: "" },
        skill: {
          type: "passive",
          unlock: { tier: 1, levelRequired: 0, attributeRequirements: {}, prerequisiteSkills: [] },
          formulas: [],
        },
      },
    };
    const code = getEvent(emptyPassive, "gml_Object_o_pass_skill_empty_passive_Other_17.gml");
    expect(code).toBe("event_inherited();");
  });
});

// ── CSX generation (P4) ─────────────────────────────────────

describe("csx generation", () => {
  describe("skillObjectDefs", () => {
    it("cleave: 4 objects (skill, ico, spell, birth)", () => {
      const defs = skillObjectDefs(cleaveFixture);
      expect(defs).toHaveLength(4);
      expect(defs[0]).toEqual({ name: "o_skill_cleave", parent: "o_skill", spriteName: "s_skills_cleave" });
      expect(defs[1]).toEqual({ name: "o_skill_cleave_ico", parent: "o_skill_ico", spriteName: "s_skills_cleave" });
      expect(defs[2]).toEqual({ name: "o_cleave", parent: "o_aoe_spell_animated" });
      expect(defs[3]).toEqual({ name: "o_cleave_birth", parent: "o_spellbirth" });
    });
  });

  describe("buffObjectDefs", () => {
    it("steel_feast: 1 object with stance parent", () => {
      const defs = buffObjectDefs(steelFeastFixture);
      expect(defs).toHaveLength(1);
      expect(defs[0]).toEqual({ name: "o_b_steel_feast", parent: "o_buff_stance", spriteName: "s_skills_steelfeast" });
    });
  });

  describe("generateCsx", () => {
    it("produces valid C# script structure", () => {
      const events = generateSkill(cleaveFixture);
      const objects = skillObjectDefs(cleaveFixture);
      const csx = generateCsx({ objects, events });

      // Must contain UTMT boilerplate
      expect(csx).toContain("EnsureDataLoaded();");
      expect(csx).toContain("using UndertaleModLib.Models;");

      // Phase 1: object creation
      expect(csx).toContain('Data.GameObjects.ByName("o_skill_cleave")');
      expect(csx).toContain('Data.Strings.MakeString("o_skill_cleave")');
      expect(csx).toContain('Data.GameObjects.ByName("o_skill")');
      // spell parent is now the GML class name directly
      expect(csx).toContain('Data.GameObjects.ByName("o_aoe_spell_animated")');

      // Phase 2: event import
      expect(csx).toContain("CodeImportGroup");
      expect(csx).toContain("AutoCreateAssets = true");
      expect(csx).toContain("importGroup.Import();");

      // Must reference all generated events
      for (const event of events) {
        const codeName = event.filename.replace(/\.gml$/, "");
        expect(csx).toContain(`QueueReplace("${codeName}"`);
      }
    });

    it("escapes double quotes in GML for C# verbatim strings", () => {
      const injection: CsxSkillInjection = {
        objects: [],
        events: [
          {
            filename: "gml_Object_o_test_Create_0.gml",
            code: 'name = "test_value";',
          },
        ],
      };
      const csx = generateCsx(injection);
      // In C# verbatim string, " becomes ""
      expect(csx).toContain('name = ""test_value"";');
    });

    it("buff csx: correct parent and events", () => {
      const events = generateBuff(steelFeastFixture);
      const objects = buffObjectDefs(steelFeastFixture);
      const csx = generateCsx({ objects, events });

      // Object creation with correct parent
      expect(csx).toContain('Data.GameObjects.ByName("o_b_steel_feast")');
      expect(csx).toContain('Data.GameObjects.ByName("o_buff_stance")');

      // All events imported (Create_0 + Other_15 + 4 custom)
      expect(csx).toContain('QueueReplace("gml_Object_o_b_steel_feast_Create_0"');
      expect(csx).toContain('QueueReplace("gml_Object_o_b_steel_feast_Other_15"');
      expect(csx).toContain('QueueReplace("gml_Object_o_b_steel_feast_Other_14"');
      expect(csx).toContain('QueueReplace("gml_Object_o_b_steel_feast_Other_20"');
      expect(csx).toContain('QueueReplace("gml_Object_o_b_steel_feast_Other_21"');
      expect(csx).toContain('QueueReplace("gml_Object_o_b_steel_feast_Alarm_2"');
    });

    it("includes CSV injection when csvRows provided", () => {
      const csx = generateCsx({
        objects: [],
        events: [],
        csvRows: [["Cleave", "o_cut_wave_birth", "Target Area"]],
      });
      expect(csx).toContain("Phase 3: Inject CSV rows");
      expect(csx).toContain("table_skills_stats");
      expect(csx).toContain("Cleave;o_cut_wave_birth;Target Area");
    });

    it("CSV row builds semicolon-delimited string", () => {
      const csx = generateCsx({
        objects: [],
        events: [],
        csvRows: [["Test Skill", "", "Target Area"]],
      });
      // Row should be joined with semicolons into a single string
      expect(csx).toContain("Test Skill;;Target Area");
      // Should modify table_skills_stats, not ds_grid
      expect(csx).toContain("gml_GlobalScript_table_skills_stats");
      expect(csx).not.toContain("ds_grid");
    });

    it("includes text injection when textEntries provided", () => {
      const csx = generateCsx({
        objects: [],
        events: [],
        textEntries: [{ skillName: "cleave", displayName: "Cleave", description: "A sweeping attack." }],
      });
      expect(csx).toContain("Phase 4: Inject text entries");
      expect(csx).toContain("skill_name_text");
      expect(csx).toContain("skill_desc");
      expect(csx).toContain("ds_map_set");
      expect(csx).toContain("textLoader_Other_25");
    });

    it("omits optional phases when not provided", () => {
      const csx = generateCsx({
        objects: [{ name: "o_test", parent: "o_skill" }],
        events: [],
      });
      expect(csx).not.toContain("Phase 3");
      expect(csx).not.toContain("Phase 4");
    });

    it("includes sprite assignment when spriteName provided", () => {
      const csx = generateCsx({
        objects: [{ name: "o_test", parent: "o_skill", spriteName: "s_test_sprite" }],
        events: [],
      });
      expect(csx).toContain('Data.Sprites.ByName("s_test_sprite")');
      expect(csx).toContain("obj.Sprite = sprite;");
    });

    it("omits sprite block when spriteName not provided", () => {
      const csx = generateCsx({
        objects: [{ name: "o_test", parent: "o_skill" }],
        events: [],
      });
      expect(csx).not.toContain("Data.Sprites.ByName");
      expect(csx).not.toContain("obj.Sprite");
    });

    it("includes skill tree registration when skillTreeRegistrations provided", () => {
      const reg: CsxSkillTreeRegistration = {
        categoryObject: "o_skill_category_basic_skills",
        skillObjectName: "o_skill_cleave",
        x: 176,
        y: 55,
        varName: "_cleave",
      };
      const csx = generateCsx({
        objects: [],
        events: [],
        skillTreeRegistrations: [reg],
      });
      expect(csx).toContain("Phase 5: Register skills in category trees");
      // Create_0 patch: look up skill object and modify array
      expect(csx).toContain('Data.GameObjects.ByName("o_skill_cleave")');
      expect(csx).toContain("Data.GameObjects.IndexOf(skillObj)");
      expect(csx).toContain('gml_Object_o_skill_category_basic_skills_Create_0');
      expect(csx).toContain('skill = [');
      // Other_24 patch: ctr_SkillPoint
      expect(csx).toContain('gml_Object_o_skill_category_basic_skills_Other_24');
      expect(csx).toContain("ctr_SkillPoint(connectionsRender");
      expect(csx).toContain("176, 55");
    });

    it("includes addConnectedPoints when prerequisites provided", () => {
      const reg: CsxSkillTreeRegistration = {
        categoryObject: "o_skill_category_axe",
        skillObjectName: "o_skill_my_axe",
        x: 62,
        y: 55,
        varName: "_myAxe",
        prerequisites: ["_cripplingLunge", "_ferocity"],
      };
      const csx = generateCsx({
        objects: [],
        events: [],
        skillTreeRegistrations: [reg],
      });
      expect(csx).toContain("addConnectedPoints([_cripplingLunge, _ferocity])");
    });

    it("omits Phase 5 when skillTreeRegistrations not provided", () => {
      const csx = generateCsx({
        objects: [{ name: "o_test", parent: "o_skill" }],
        events: [],
      });
      expect(csx).not.toContain("Phase 5");
      expect(csx).not.toContain("ctr_SkillPoint");
    });
  });
});

// ── Spell Create_0 templates (shell / multiturn) ────────────

describe("spell Create_0: shell_damage", () => {
  it("darkbolt shell Create_0: is_missile + speed + sound", () => {
    const code = getEvent(darkboltFixture, "gml_Object_o_darkbolt_Create_0.gml");
    expect(code).toContain("event_inherited();");
    expect(code).toContain("scr_damage_init();");
    expect(code).toContain("is_missile = true;");
    expect(code).toContain("speed = 10;");
    expect(code).toContain("can_reflect = true;");
    expect(code).not.toContain("global.object_name");
    expect(code).toContain("scr_audio_play_at(1958);");
  });
});

// ── ico Create_0 (unlock conditions) ────────────────────────

describe("ico Create_0: unlock conditions", () => {
  it("default unlock: only level_to_open emitted", () => {
    const code = getEvent(cleaveFixture, "gml_Object_o_skill_cleave_ico_Create_0.gml");
    expect(code).toBe(
      [
        "event_inherited();",
        "child_skill = o_skill_cleave;",
        "event_perform_object(child_skill, ev_create, 0);",
        "level_to_open = 1;",
      ].join("\n"),
    );
  });

  it("emits attribute requirements", () => {
    const file = createActiveSkill("test_attr");
    const skill = file.data.skill;
    if (skill.type !== "active") throw new Error("unreachable");
    skill.unlock.attributeRequirements = { WIL: 8, STR: 8 };

    const code = getEvent(file, "gml_Object_o_skill_test_attr_ico_Create_0.gml");
    expect(code).toContain('attributes_names_to_open = ["WIL", "STR"];');
    expect(code).toContain("attributes_value_to_open = 8;");
  });

  it("uses max attribute value when values differ", () => {
    const file = createActiveSkill("test_maxattr");
    const skill = file.data.skill;
    if (skill.type !== "active") throw new Error("unreachable");
    skill.unlock.attributeRequirements = { AGL: 4, WIL: 14 };

    const code = getEvent(file, "gml_Object_o_skill_test_maxattr_ico_Create_0.gml");
    expect(code).toContain("attributes_value_to_open = 14;");
  });

  it("emits level_to_open when > 0", () => {
    const file = createActiveSkill("test_lvl");
    const skill = file.data.skill;
    if (skill.type !== "active") throw new Error("unreachable");
    skill.unlock.levelRequired = 10;

    const code = getEvent(file, "gml_Object_o_skill_test_lvl_ico_Create_0.gml");
    expect(code).toContain("level_to_open = 10;");
  });

  it("emits tier_to_open placeholder when tier > 1", () => {
    const file = createActiveSkill("test_tier");
    const skill = file.data.skill;
    if (skill.type !== "active") throw new Error("unreachable");
    skill.unlock.tier = 3;

    const code = getEvent(file, "gml_Object_o_skill_test_tier_ico_Create_0.gml");
    expect(code).toContain("tier_to_open = /* global.<tree>_tier2 */;");
  });

  it("resolves tier_to_open when treeName is provided", () => {
    const file = createActiveSkill("test_tier_resolved");
    const skill = file.data.skill;
    if (skill.type !== "active") throw new Error("unreachable");
    skill.unlock.tier = 3;

    const results = generateSkill(file, "dual_wield");
    const event = results.find((r) => r.filename === "gml_Object_o_skill_test_tier_resolved_ico_Create_0.gml");
    expect(event!.code).toContain("tier_to_open = global.dual_wield_tier2;");
    expect(event!.code).not.toContain("/*");
  });

  it("omits level_to_open when 0", () => {
    const file = createActiveSkill("test_nolvl");
    const skill = file.data.skill;
    if (skill.type !== "active") throw new Error("unreachable");
    skill.unlock.levelRequired = 0;

    const code = getEvent(file, "gml_Object_o_skill_test_nolvl_ico_Create_0.gml");
    expect(code).not.toContain("level_to_open");
  });

  it("full unlock: all fields present", () => {
    const file = createActiveSkill("test_full");
    const skill = file.data.skill;
    if (skill.type !== "active") throw new Error("unreachable");
    skill.unlock = {
      tier: 2,
      levelRequired: 8,
      attributeRequirements: { STR: 6, AGL: 6 },
      prerequisiteSkills: ["o_skill_bash"],
    };

    const code = getEvent(file, "gml_Object_o_skill_test_full_ico_Create_0.gml");
    expect(code).toContain("event_inherited();");
    expect(code).toContain('attributes_names_to_open = ["STR", "AGL"];');
    expect(code).toContain("attributes_value_to_open = 6;");
    expect(code).toContain("level_to_open = 8;");
    expect(code).toContain("tier_to_open = /* global.<tree>_tier1 */;");
    // prerequisiteSkills is modder-only, not emitted to GML
    expect(code).not.toContain("prerequisiteSkills");
    expect(code).not.toContain("o_skill_bash");
  });
});

describe("spell Create_0: multiturn", () => {
  it("generates skill_duration + event_inherited", () => {
    const file = createActiveSkill("test_mt");
    const skill = file.data.skill;
    if (skill.type !== "active") throw new Error("unreachable");
    skill.spell.parent = "o_aoe_spell_multiturn";
    skill.spell.skillDuration = 3;
    skill.spell.sound = 999;
    skill.spell.effects = [{ kind: "custom", gml: "// placeholder" }];

    const code = getEvent(file, "gml_Object_o_test_mt_Create_0.gml");
    expect(code).toContain("event_inherited();");
    expect(code).toContain("scr_damage_init();");
    expect(code).toContain("skill_duration = 3;");
    expect(code).toContain("scr_audio_play_at(999);");
  });
});

// ── SkillTreeFile schema ────────────────────────────────────

describe("SkillTreeFile schema validation", () => {
  it("createSkillTree produces valid file", () => {
    const file = createSkillTree("my_tree");
    const result = parseSkillTreeFile(file);
    expect(result.success).toBe(true);
  });

  it("rejects empty name", () => {
    const file = createSkillTree("test");
    file.data.meta.name = "";
    const result = parseSkillTreeFile(file);
    expect(result.success).toBe(false);
  });

  it("rejects invalid parentCategory", () => {
    const file = createSkillTree("test");
    (file.data.tree.parentCategory as string) = "magic";
    const result = parseSkillTreeFile(file);
    expect(result.success).toBe(false);
  });

  it("accepts valid nodes and dependencies", () => {
    const file = createSkillTree("test");
    file.data.tree.nodes = [
      { ref: { type: "project", skillName: "slash" }, varName: "_slash" },
      { ref: { type: "existing", objectName: "o_skill_cleave" }, varName: "_cleave" },
    ];
    file.data.tree.dependencies = [{ from: 0, to: 1 }];
    const result = parseSkillTreeFile(file);
    expect(result.success).toBe(true);
  });

  it("rejects node with empty varName", () => {
    const file = createSkillTree("test");
    file.data.tree.nodes = [
      { ref: { type: "project", skillName: "slash" }, varName: "" },
    ];
    const result = parseSkillTreeFile(file);
    expect(result.success).toBe(false);
  });
});

// ── Auto-layout algorithm ───────────────────────────────────

describe("auto-layout: tier assignment", () => {
  it("single node gets tier 1", () => {
    const tiers = assignTiers(
      [{ ref: { type: "project", skillName: "a" }, varName: "_a" }],
      [],
    );
    expect(tiers).toEqual([1]);
  });

  it("linear chain: a → b → c", () => {
    const nodes = [
      { ref: { type: "project", skillName: "a" }, varName: "_a" },
      { ref: { type: "project", skillName: "b" }, varName: "_b" },
      { ref: { type: "project", skillName: "c" }, varName: "_c" },
    ] as const;
    const deps = [
      { from: 0, to: 1 },
      { from: 1, to: 2 },
    ];
    const tiers = assignTiers([...nodes], deps);
    expect(tiers).toEqual([1, 2, 3]);
  });

  it("diamond: a → b, a → c, b → d, c → d", () => {
    const nodes = ["a", "b", "c", "d"].map((n) => ({
      ref: { type: "project" as const, skillName: n },
      varName: `_${n}`,
    }));
    const deps = [
      { from: 0, to: 1 },
      { from: 0, to: 2 },
      { from: 1, to: 3 },
      { from: 2, to: 3 },
    ];
    const tiers = assignTiers(nodes, deps);
    expect(tiers).toEqual([1, 2, 2, 3]);
  });

  it("multiple roots", () => {
    const nodes = ["a", "b", "c"].map((n) => ({
      ref: { type: "project" as const, skillName: n },
      varName: `_${n}`,
    }));
    // no deps — all tier 1
    const tiers = assignTiers(nodes, []);
    expect(tiers).toEqual([1, 1, 1]);
  });
});

describe("auto-layout: coordinate computation", () => {
  it("positions single node at (24, 55)", () => {
    const nodes = [{ ref: { type: "project" as const, skillName: "a" }, varName: "_a" }];
    const layout = computeLayout(nodes, []);
    expect(layout).toHaveLength(1);
    expect(layout[0].x).toBe(24);
    expect(layout[0].y).toBe(55);
    expect(layout[0].tier).toBe(1);
  });

  it("two nodes same tier: spaced 38px apart", () => {
    const nodes = ["a", "b"].map((n) => ({
      ref: { type: "project" as const, skillName: n },
      varName: `_${n}`,
    }));
    const layout = computeLayout(nodes, []);
    expect(layout[0].x).toBe(24);
    expect(layout[1].x).toBe(62); // 24 + 38
    expect(layout[0].y).toBe(layout[1].y); // same tier
  });

  it("two tiers: y spaced 56px apart", () => {
    const nodes = ["a", "b"].map((n) => ({
      ref: { type: "project" as const, skillName: n },
      varName: `_${n}`,
    }));
    const deps = [{ from: 0, to: 1 }];
    const layout = computeLayout(nodes, deps);
    expect(layout[0].y).toBe(55);
    expect(layout[1].y).toBe(111); // 55 + 56
  });
});

// ── Skill tree CSX generation ───────────────────────────────

describe("skill tree CSX generation", () => {
  function makeTreeFile(): SkillTreeFile {
    const file = createSkillTree("dual_wield");
    file.data.meta.displayName = "Dual Wielding";
    file.data.tree.parentCategory = "weapon";
    file.data.tree.nodes = [
      { ref: { type: "project", skillName: "slash" }, varName: "_slash" },
      { ref: { type: "project", skillName: "riposte" }, varName: "_riposte" },
      { ref: { type: "existing", objectName: "o_skill_cleave" }, varName: "_cleave" },
    ];
    file.data.tree.dependencies = [
      { from: 0, to: 2 },
      { from: 1, to: 2 },
    ];
    return file;
  }

  it("buildTreeCreation produces correct categoryObject", () => {
    const creation = buildTreeCreation(makeTreeFile());
    expect(creation.categoryObject).toBe("o_skill_category_dual_wield");
    expect(creation.parentCategoryObject).toBe("o_skill_category_weapon");
    expect(creation.displayName).toBe("Dual Wielding");
    expect(creation.layout).toHaveLength(3);
  });

  it("buildTreeCreation auto-layouts tiers", () => {
    const creation = buildTreeCreation(makeTreeFile());
    // slash+riposte → tier 1, cleave → tier 2  
    expect(creation.layout[0].tier).toBe(1);
    expect(creation.layout[1].tier).toBe(1);
    expect(creation.layout[2].tier).toBe(2);
  });

  it("genSkillTreeCreation produces Phase 6A: object creation", () => {
    const creation = buildTreeCreation(makeTreeFile());
    const csx = genSkillTreeCreation(creation);
    expect(csx).toContain("Phase 6A");
    expect(csx).toContain('Data.GameObjects.ByName("o_skill_category_dual_wield")');
    expect(csx).toContain('Data.GameObjects.ByName("o_skill_category_weapon")');
  });

  it("genSkillTreeCreation produces Phase 6B: Create_0 with skill array", () => {
    const creation = buildTreeCreation(makeTreeFile());
    const csx = genSkillTreeCreation(creation);
    expect(csx).toContain("Phase 6B");
    expect(csx).toContain('text = \\"Dual Wielding\\"');
    expect(csx).toContain("skill = [");
    // skill[] must use ico objects, not main skill objects
    expect(csx).toContain('Data.GameObjects.ByName("o_skill_slash_ico")');
    expect(csx).toContain('Data.GameObjects.ByName("o_skill_riposte_ico")');
    expect(csx).toContain('Data.GameObjects.ByName("o_skill_cleave_ico")');
  });

  it("genSkillTreeCreation produces Phase 6C: Other_24 layout", () => {
    const creation = buildTreeCreation(makeTreeFile());
    const csx = genSkillTreeCreation(creation);
    expect(csx).toContain("Phase 6C");
    expect(csx).toContain("ctr_SkillPoint");
    expect(csx).toContain("_slash");
    expect(csx).toContain("_riposte");
    expect(csx).toContain("_cleave");
  });

  it("genSkillTreeCreation produces addConnectedPoints for deps", () => {
    const creation = buildTreeCreation(makeTreeFile());
    const csx = genSkillTreeCreation(creation);
    // cleave (index 2) depends on slash (0) and riposte (1)
    expect(csx).toContain("_cleave.addConnectedPoints([_slash, _riposte])");
  });

  it("utility tree maps to correct parent", () => {
    const file = makeTreeFile();
    file.data.tree.parentCategory = "utility";
    const creation = buildTreeCreation(file);
    expect(creation.parentCategoryObject).toBe("o_skill_category_utility");
  });

  it("optional branchSprite included in CSX", () => {
    const file = makeTreeFile();
    file.data.tree.branchSprite = "s_skill_line_branch";
    const creation = buildTreeCreation(file);
    const csx = genSkillTreeCreation(creation);
    expect(csx).toContain("branch_sprite");
    expect(csx).toContain('Data.Sprites.ByName("s_skill_line_branch")');
  });

  it("Phase 6 integrated into generateCsx", () => {
    const creation = buildTreeCreation(makeTreeFile());
    const csx = generateCsx({
      objects: [],
      events: [],
      skillTreeCreations: [creation],
    });
    expect(csx).toContain("Phase 6");
    expect(csx).toContain("o_skill_category_dual_wield");
    expect(csx).toContain('ScriptMessage("SkillForge injection complete.");');
  });
});

describe("tier initialization (Phase 7)", () => {
  function makeTreeFile(): SkillTreeFile {
    const file = createSkillTree("dual_wield");
    file.data.meta.displayName = "Dual Wielding";
    file.data.tree.parentCategory = "weapon";
    file.data.tree.nodes = [
      { ref: { type: "project", skillName: "slash" }, varName: "_slash" },
      { ref: { type: "project", skillName: "riposte" }, varName: "_riposte" },
      { ref: { type: "existing", objectName: "o_skill_cleave_ico" }, varName: "_cleave" },
    ];
    file.data.tree.dependencies = [
      { from: 0, to: 2 },
      { from: 1, to: 2 },
    ];
    return file;
  }

  it("buildTierInits groups icos by tier", () => {
    const creation = buildTreeCreation(makeTreeFile());
    const tierInit = buildTierInits(creation);

    expect(tierInit.treeName).toBe("dual_wield");
    expect(tierInit.displayName).toBe("Dual Wielding");
    expect(tierInit.tiers).toHaveLength(2);
    expect(tierInit.tiers[0].tier).toBe(1);
    expect(tierInit.tiers[0].icos).toEqual(["o_skill_slash_ico", "o_skill_riposte_ico"]);
    expect(tierInit.tiers[1].tier).toBe(2);
    expect(tierInit.tiers[1].icos).toEqual(["o_skill_cleave_ico"]);
  });

  it("buildTierInits uses objectName for existing refs", () => {
    const creation = buildTreeCreation(makeTreeFile());
    const tierInit = buildTierInits(creation);
    // o_skill_cleave_ico is an existing ref — objectName used directly
    expect(tierInit.tiers[1].icos).toContain("o_skill_cleave_ico");
  });

  it("Phase 7A: generates scr_skill_tier_init patch", () => {
    const tierInit: CsxTierInit = {
      treeName: "dual_wield",
      displayName: "Dual Wielding",
      tiers: [
        { tier: 1, icos: ["o_skill_slash_ico", "o_skill_riposte_ico"] },
        { tier: 2, icos: ["o_skill_cleave_ico"] },
      ],
    };

    const csx = generateCsx({
      objects: [],
      events: [],
      tierInits: [tierInit],
    });

    expect(csx).toContain("Phase 7A");
    expect(csx).toContain("gml_GlobalScript_scr_skill_tier_init");
    expect(csx).toContain("global.dual_wield_tier1");
    expect(csx).toContain("global.dual_wield_tier2");
    expect(csx).toContain("o_skill_slash_ico");
    expect(csx).toContain("o_skill_riposte_ico");
    expect(csx).toContain("o_skill_cleave_ico");
  });

  it("Phase 7B: generates character tier registration", () => {
    const tierInit: CsxTierInit = {
      treeName: "dual_wield",
      displayName: "Dual Wielding",
      tiers: [
        { tier: 1, icos: ["o_skill_slash_ico"] },
      ],
    };

    const csx = generateCsx({
      objects: [],
      events: [],
      tierInits: [tierInit],
    });

    expect(csx).toContain("Phase 7B");
    expect(csx).toContain("gml_Object_o_dataLoader_Other_10");
    expect(csx).toContain("ds_map_find_first(global.classesMap)");
    expect(csx).toContain("array_push(_sfTiers, global.dual_wield_tier1)");
  });

  it("Phase 7 omitted when no tierInits", () => {
    const csx = generateCsx({
      objects: [],
      events: [],
    });

    expect(csx).not.toContain("Phase 7");
    expect(csx).not.toContain("scr_skill_tier_init");
  });
});

describe("skill menu registration (Phase 8)", () => {
  it("Phase 8 registers weapon tree in meta-category 0", () => {
    const creation: CsxSkillTreeCreation = {
      categoryObject: "o_skill_category_my_swords",
      parentCategoryObject: "o_skill_category_weapon",
      displayName: "Custom Swords",
      layout: [],
      dependencies: [],
    };
    const csx = generateCsx({
      objects: [],
      events: [],
      skillTreeCreations: [creation],
    });
    expect(csx).toContain("Phase 8");
    expect(csx).toContain("gml_Object_o_skillmenu_Create_0");
    expect(csx).toContain("array_push(_metaCategoriesArray[0], o_skill_category_my_swords)");
  });

  it("Phase 8 registers utility tree in meta-category 1", () => {
    const creation: CsxSkillTreeCreation = {
      categoryObject: "o_skill_category_my_util",
      parentCategoryObject: "o_skill_category_utility",
      displayName: "Custom Utility",
      layout: [],
      dependencies: [],
    };
    const csx = generateCsx({
      objects: [],
      events: [],
      skillTreeCreations: [creation],
    });
    expect(csx).toContain("array_push(_metaCategoriesArray[1], o_skill_category_my_util)");
  });

  it("Phase 8 omitted when no tree creations", () => {
    const csx = generateCsx({
      objects: [],
      events: [],
    });
    expect(csx).not.toContain("Phase 8");
    expect(csx).not.toContain("o_skillmenu");
  });

  it("Phase 4B registers tier_name for new trees", () => {
    const creation: CsxSkillTreeCreation = {
      categoryObject: "o_skill_category_my_swords",
      parentCategoryObject: "o_skill_category_weapon",
      displayName: "Custom Swords",
      layout: [],
      dependencies: [],
    };
    const csx = generateCsx({
      objects: [],
      events: [],
      skillTreeCreations: [creation],
    });
    expect(csx).toContain("Phase 4B");
    expect(csx).toContain("global.tier_name");
    expect(csx).toContain('ds_map_set(global.tier_name, \\"Custom Swords\\", \\"Custom Swords\\")');
  });

  it("Phase 4B omitted when no tree creations", () => {
    const csx = generateCsx({
      objects: [],
      events: [],
    });
    expect(csx).not.toContain("Phase 4B");
    expect(csx).not.toContain("tier_name");
  });
});

// ── E2E: full project → CSX ─────────────────────────────────

describe("E2E: buildProjectInjection + generateCsx", () => {
  function makeProject(): ProjectData {
    return {
      meta: { name: "test_mod", displayName: "Test Mod", description: "E2E test" },
      skills: [
        // Use cleave fixture data (active skill with CSV + formulas + spell)
        cleaveFixture.data,
        // Use swipe fixture data (active skill with full chain)
        swipeFixture.data,
      ],
      buffs: [
        // Use steel_feast fixture data (buff with stat modifiers)
        steelFeastFixture.data,
      ],
      trees: [
        {
          meta: { name: "test_weapons", displayName: "Test Weapons" },
          tree: {
            parentCategory: "weapon" as const,
            nodes: [
              { ref: { type: "project" as const, skillName: "cleave" }, varName: "_cleave" },
              { ref: { type: "project" as const, skillName: "swipe" }, varName: "_swipe" },
              { ref: { type: "existing" as const, objectName: "o_skill_bash_ico" }, varName: "_bash" },
            ],
            dependencies: [
              { from: 0, to: 2 },  // cleave → bash
              { from: 1, to: 2 },  // swipe → bash
            ],
          },
        },
      ],
    };
  }

  it("buildProjectInjection assembles all phases", () => {
    const injection = buildProjectInjection(makeProject());

    // Phase 1: objects from 2 active skills + 1 buff
    // cleave: o_skill_cleave, o_skill_cleave_ico, o_cleave, o_cleave_birth
    // swipe:  o_skill_swipe, o_skill_swipe_ico, o_swipe, o_swipe_birth
    // buff:   o_b_steel_feast
    expect(injection.objects).toHaveLength(9);
    expect(injection.objects.map((o) => o.name)).toContain("o_skill_cleave");
    expect(injection.objects.map((o) => o.name)).toContain("o_skill_swipe_ico");
    expect(injection.objects.map((o) => o.name)).toContain("o_b_steel_feast");

    // Phase 2: events from skills + buff
    expect(injection.events.length).toBeGreaterThan(0);
    const filenames = injection.events.map((e) => e.filename);
    expect(filenames).toContain("gml_Object_o_skill_cleave_Other_17.gml");
    expect(filenames).toContain("gml_Object_o_swipe_Other_10.gml");
    expect(filenames).toContain("gml_Object_o_b_steel_feast_Create_0.gml");

    // Phase 3: CSV rows (2 active skills)
    expect(injection.csvRows).toHaveLength(2);
    expect(injection.csvRows![0][0]).toBe("Cleave");
    expect(injection.csvRows![1][0]).toBe("Swipe");

    // Phase 4: text entries (2 active skills)
    expect(injection.textEntries).toHaveLength(2);
    expect(injection.textEntries![0].skillName).toBe("cleave");
    expect(injection.textEntries![1].skillName).toBe("swipe");

    // Phase 6: skill tree creation (1 tree)
    expect(injection.skillTreeCreations).toHaveLength(1);
    expect(injection.skillTreeCreations![0].categoryObject).toBe("o_skill_category_test_weapons");
    expect(injection.skillTreeCreations![0].displayName).toBe("Test Weapons");
    expect(injection.skillTreeCreations![0].layout).toHaveLength(3);

    // Phase 7: tier inits (1 tree)
    expect(injection.tierInits).toHaveLength(1);
    expect(injection.tierInits![0].treeName).toBe("test_weapons");
    expect(injection.tierInits![0].tiers).toHaveLength(2);
    // tier 1: cleave + swipe icos
    expect(injection.tierInits![0].tiers[0].tier).toBe(1);
    expect(injection.tierInits![0].tiers[0].icos).toContain("o_skill_cleave_ico");
    expect(injection.tierInits![0].tiers[0].icos).toContain("o_skill_swipe_ico");
    // tier 2: bash ico (existing ref)
    expect(injection.tierInits![0].tiers[1].tier).toBe(2);
    expect(injection.tierInits![0].tiers[1].icos).toContain("o_skill_bash_ico");
  });

  it("generates complete CSX with all 7 phases", () => {
    const injection = buildProjectInjection(makeProject());
    const csx = generateCsx(injection);

    // Valid C# structure
    expect(csx).toContain("EnsureDataLoaded();");
    expect(csx).toContain('ScriptMessage("SkillForge injection complete.");');

    // Phase 1: object creation
    expect(csx).toContain("Phase 1");
    expect(csx).toContain('"o_skill_cleave"');
    expect(csx).toContain('"o_b_steel_feast"');

    // Phase 2: code import
    expect(csx).toContain("Phase 2");
    expect(csx).toContain("CodeImportGroup");
    expect(csx).toContain("QueueReplace");

    // Phase 3: CSV injection
    expect(csx).toContain("Phase 3");
    expect(csx).toContain("table_skills_stats");
    expect(csx).toContain("Cleave");
    expect(csx).toContain("Swipe");

    // Phase 4: text injection
    expect(csx).toContain("Phase 4");
    expect(csx).toContain("skill_name_text");
    expect(csx).toContain("skill_desc");

    // Phase 6: tree creation
    expect(csx).toContain("Phase 6");
    expect(csx).toContain("o_skill_category_test_weapons");
    expect(csx).toContain("o_skill_category_weapon");
    expect(csx).toContain("ctr_SkillPoint");

    // Phase 7A: tier init
    expect(csx).toContain("Phase 7A");
    expect(csx).toContain("gml_GlobalScript_scr_skill_tier_init");
    expect(csx).toContain("global.test_weapons_tier1");
    expect(csx).toContain("global.test_weapons_tier2");

    // Phase 7B: character registration
    expect(csx).toContain("Phase 7B");
    expect(csx).toContain("gml_Object_o_dataLoader_Other_10");
    expect(csx).toContain("array_push(_sfTiers, global.test_weapons_tier1)");

    // Phase 4B: tier_name text injection
    expect(csx).toContain("Phase 4B");
    expect(csx).toContain("global.tier_name");
    expect(csx).toContain('ds_map_set(global.tier_name, \\"Test Weapons\\", \\"Test Weapons\\")');

    // Phase 8: skill menu registration
    expect(csx).toContain("Phase 8");
    expect(csx).toContain("gml_Object_o_skillmenu_Create_0");
    expect(csx).toContain("array_push(_metaCategoriesArray[0], o_skill_category_test_weapons)");
  });

  it("resolves tier_to_open via tree name for tier 2+ skills", () => {
    // Build a project where swipe is tier 2 (depends on cleave)
    const project = makeProject();
    const swipeSkill = project.skills.find((s) => s.meta.name === "swipe")!;
    if (swipeSkill.skill.type === "active") {
      swipeSkill.skill.unlock.tier = 2;
    }

    const injection = buildProjectInjection(project);
    const swipeIco = injection.events.find((e) =>
      e.filename === "gml_Object_o_skill_swipe_ico_Create_0.gml"
    );
    expect(swipeIco).toBeDefined();
    // treeName resolved: "test_weapons", tier 2 → tier_to_open = global.test_weapons_tier1
    expect(swipeIco!.code).toContain("tier_to_open = global.test_weapons_tier1;");
    expect(swipeIco!.code).not.toContain("/*");
  });

  it("CSX output starts and ends correctly", () => {
    const injection = buildProjectInjection(makeProject());
    const csx = generateCsx(injection);

    // Starts with header
    expect(csx).toMatch(/^\s*\/\/ Auto-generated by SkillForge/);
    // Ends with success message
    expect(csx).toContain('ScriptMessage("SkillForge injection complete.");');
    // Contains all phases
    for (const phase of ["Phase 1", "Phase 2", "Phase 3", "Phase 4", "Phase 4B", "Phase 6", "Phase 7A", "Phase 7B", "Phase 8"]) {
      expect(csx).toContain(phase);
    }
  });
});

// ── E2E: mixed active + passive project ─────────────────────

describe("E2E: mixed active + passive project", () => {
  function makeMixedProject(): ProjectData {
    return {
      meta: { name: "mixed_mod", displayName: "Mixed Mod", description: "E2E mixed test" },
      skills: [
        cleaveFixture.data,
        adaptabilityFixture.data,
        lastEffortFixture.data,
      ],
      buffs: [],
      trees: [
        {
          meta: { name: "mixed_tree", displayName: "Mixed Tree" },
          tree: {
            parentCategory: "weapon" as const,
            nodes: [
              { ref: { type: "project" as const, skillName: "cleave" }, varName: "_cleave" },
              { ref: { type: "project" as const, skillName: "adaptability" }, varName: "_adapt" },
              { ref: { type: "project" as const, skillName: "last_effort" }, varName: "_le" },
            ],
            dependencies: [
              { from: 1, to: 0 },  // adaptability → cleave
              { from: 2, to: 1 },  // last_effort → adaptability
            ],
          },
        },
      ],
    };
  }

  it("objects: active has 4 objects, passives have 1 each", () => {
    const injection = buildProjectInjection(makeMixedProject());
    // cleave: o_skill_cleave, o_skill_cleave_ico, o_cleave, o_cleave_birth (4)
    // adaptability: o_pass_skill_adaptability (1)
    // last_effort: o_pass_skill_last_effort (1)
    expect(injection.objects).toHaveLength(6);
    const names = injection.objects.map((o) => o.name);
    expect(names).toContain("o_skill_cleave");
    expect(names).toContain("o_skill_cleave_ico");
    expect(names).toContain("o_pass_skill_adaptability");
    expect(names).toContain("o_pass_skill_last_effort");
  });

  it("events include passive create/other17 files", () => {
    const injection = buildProjectInjection(makeMixedProject());
    const filenames = injection.events.map((e) => e.filename);
    // Active skill events
    expect(filenames).toContain("gml_Object_o_skill_cleave_Other_17.gml");
    // Passive events
    expect(filenames).toContain("gml_Object_o_pass_skill_adaptability_Create_0.gml");
    expect(filenames).toContain("gml_Object_o_pass_skill_adaptability_Other_17.gml");
    expect(filenames).toContain("gml_Object_o_pass_skill_last_effort_Create_0.gml");
    expect(filenames).toContain("gml_Object_o_pass_skill_last_effort_Other_17.gml");
    expect(filenames).toContain("gml_Object_o_pass_skill_last_effort_Other_19.gml");
  });

  it("CSV rows only from active skills (not passives)", () => {
    const injection = buildProjectInjection(makeMixedProject());
    expect(injection.csvRows).toHaveLength(1);  // only cleave
  });

  it("text entries for all skills including passives", () => {
    const injection = buildProjectInjection(makeMixedProject());
    const names = injection.textEntries!.map((t) => t.skillName);
    expect(names).toContain("cleave");
    expect(names).toContain("adaptability");
    expect(names).toContain("last_effort");
  });

  it("tree CSX resolves passive ico name (no _ico suffix)", () => {
    const injection = buildProjectInjection(makeMixedProject());
    const csx = generateCsx(injection);
    // Active: o_skill_cleave_ico
    expect(csx).toContain("o_skill_cleave_ico");
    // Passive: o_pass_skill_adaptability (NOT o_skill_adaptability_ico)
    expect(csx).toContain("o_pass_skill_adaptability");
    expect(csx).not.toContain("o_skill_adaptability_ico");
    // Passive: o_pass_skill_last_effort
    expect(csx).toContain("o_pass_skill_last_effort");
    expect(csx).not.toContain("o_skill_last_effort_ico");
  });

  it("passive skill resolves tier_to_open via tree name", () => {
    const injection = buildProjectInjection(makeMixedProject());
    const leCreate = injection.events.find((e) =>
      e.filename === "gml_Object_o_pass_skill_last_effort_Create_0.gml"
    );
    expect(leCreate).toBeDefined();
    // last_effort is tier 2, tree = mixed_tree → global.mixed_tree_tier1
    expect(leCreate!.code).toContain("tier_to_open = global.mixed_tree_tier1;");
  });

  it("passive object parent is o_skill_passive", () => {
    const injection = buildProjectInjection(makeMixedProject());
    const adaptObj = injection.objects.find((o) => o.name === "o_pass_skill_adaptability");
    expect(adaptObj!.parent).toBe("o_skill_passive");
  });
});
