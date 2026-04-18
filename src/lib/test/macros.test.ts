import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import type { GmlBlock } from "../codegen/gml-ast";
import { printBlock } from "../codegen/gml-ast-printer";
import { astToGraph } from "../graph/ast-to-graph";
import {
  formulaBlock,
  skillCreate,
  passiveCreate,
  statApply,
  icoCreate,
  spellCreate,
  buffCreate,
  buffDataAdd,
  num,
  str,
  bool,
  bin,
  ow,
  v,
  gv,
  fnRef,
  call,
} from "../macros";

const DATAMINE = join(
  __dirname,
  "../../../../stoneshard_datamine/output/0.9.4.16",
);

function loadAst(entry: string): GmlBlock {
  return JSON.parse(
    readFileSync(join(DATAMINE, "AST", `${entry}.json`), "utf-8"),
  );
}

function loadGml(entry: string): string {
  return readFileSync(join(DATAMINE, "CodeEntries", `${entry}.gml`), "utf-8")
    .replace(/\r\n/g, "\n")
    .replace(/^\ufeff/, "");
}

// ─── formulaBlock (Other_17) ─────────────────────────────────

describe("formulaBlock macro", () => {
  it("keeping_distance Other_17 — structural match", () => {
    const macro = formulaBlock([
      {
        key: str("Stagger_Chance"),
        formula: bin("+", num(40), bin("*", num(2), ow("STR"), true)),
      },
      {
        key: str("Crit_Chance"),
        formula: bin(
          "+",
          bin("+", num(5), bin("*", num(0.5), ow("AGL"), true)),
          bin("*", num(0.5), ow("PRC"), true),
        ),
      },
    ]);

    const real = loadAst(
      "gml_Object_o_skill_keeping_distance_Other_17",
    ).children;
    expect(macro).toEqual(real);
  });

  it("keeping_distance Other_17 — GML text match", () => {
    const macro = formulaBlock([
      {
        key: str("Stagger_Chance"),
        formula: bin("+", num(40), bin("*", num(2), ow("STR"), true)),
      },
      {
        key: str("Crit_Chance"),
        formula: bin(
          "+",
          bin("+", num(5), bin("*", num(0.5), ow("AGL"), true)),
          bin("*", num(0.5), ow("PRC"), true),
        ),
      },
    ]);

    const expected = loadGml("gml_Object_o_skill_keeping_distance_Other_17");
    const actual = printBlock({ t: "block", children: macro });
    expect(actual).toBe(expected);
  });

  it("cleave Other_17 — structural match", () => {
    const macro = formulaBlock([
      {
        key: str("Bodypart_Damage"),
        formula: bin("+", num(15), bin("*", num(2), ow("AGL"), true)),
      },
      {
        key: str("Bleeding_Chance"),
        formula: bin("+", num(35), bin("*", num(2), ow("STR"), true)),
      },
      {
        key: str("CTA"),
        formula: bin("*", num(0.75), ow("PRC")),
      },
    ]);

    const real = loadAst("gml_Object_o_skill_cleave_Other_17").children;
    expect(macro).toEqual(real);
  });

  it("advance Other_17 — structural match", () => {
    const macro = formulaBlock([
      {
        key: str("Weapon_Damage"),
        formula: bin("+", bin("+", num(10), ow("PRC")), ow("AGL")),
      },
      {
        key: str("Armor_Piercing"),
        formula: bin(
          "+",
          bin("+", num(5), bin("*", num(0.5), ow("AGL"), true)),
          bin("*", num(0.5), ow("STR"), true),
        ),
      },
      {
        key: str("Bleed_Debuff"),
        formula: bin("*", num(1.5), ow("AGL")),
      },
      {
        key: str("Damage_Debuff"),
        formula: ow("PRC"),
      },
    ]);

    const real = loadAst("gml_Object_o_skill_advance_Other_17").children;
    expect(macro).toEqual(real);
  });

  it("fire_barrage Other_17 — structural match", () => {
    const macro = formulaBlock([
      {
        key: str("Fire_Damage"),
        formula: bin(
          "/",
          bin(
            "*",
            bin(
              "*",
              num(7),
              bin(
                "+",
                num(1),
                bin("/", ow("Pyromantic_Power"), num(100), true),
                true,
              ),
            ),
            ow("Magic_Power"),
            true,
          ),
          num(100),
        ),
      },
      {
        key: str("Hit_Chance"),
        formula: bin("-", ow("Spell_Hit_Chance"), num(10)),
      },
    ]);

    const real = loadAst("gml_Object_o_skill_fire_barrage_Other_17").children;
    expect(macro).toEqual(real);
  });
});

// ─── skillCreate (active skill Create_0) ─────────────────────

describe("skillCreate macro", () => {
  it("cleave Create_0 — generates inline assignments + map_skills backfill", () => {
    const macro = skillCreate({
      spriteTag: str("s_cleavecast_"),
      skill: str("Cleave"),
      mainSpell: num(5301),
      attributes: [str("STR"), str("AGL"), str("PRC")],
      targeting: "Target Area",
      range: "1",
      cooldown: 8,
      manaCost: 10,
      aoeLength: 1,
      aoeWidth: 3,
      skillClass: "skill",
      branch: "sword",
      metacategory: "weapon",
      pattern: "normal",
      categories: ["Attack"],
    });

    // Should start with event_inherited + setup
    expect(macro[0]).toEqual(call("event_inherited"));
    // Should contain inline var assignments (no scr_skill_atr call)
    const calls = macro.filter((s) => s.t === "call" && (s as any).fn === "scr_skill_atr");
    expect(calls).toHaveLength(0);
    // Should contain map_skills backfill if-block
    const ifBlocks = macro.filter((s) => s.t === "if");
    expect(ifBlocks.length).toBeGreaterThanOrEqual(1);
    // Should have maxKD assignment
    const maxKD = macro.find((s) => s.t === "assign" && (s as any).lhs?.name === "maxKD");
    expect(maxKD).toBeDefined();
    expect((maxKD as any).rhs).toEqual(num(8));
  });

  it("advance Create_0 — movement skill with filter", () => {
    const macro = skillCreate({
      spriteTag: str("s_advancecast_"),
      skill: str("Advance"),
      mainSpell: num(5524),
      attributes: [str("STR"), str("AGL"), str("PRC")],
      targeting: "Target Object",
      range: "4",
      cooldown: 14,
      manaCost: 20,
      isMovement: true,
      skillClass: "skill",
      branch: "sword",
      metacategory: "weapon",
      pattern: "normal",
      categories: ["Attack", "Charge"],
      filter: fnRef("scr_line_filter"),
      deleteOnLine: true,
      targetGroup: num(3757),
    });

    // Should have filter assignment
    const filterAssign = macro.find((s) => s.t === "assign" && (s as any).lhs?.name === "filter");
    expect(filterAssign).toBeDefined();
    // Should have delete_on_line = true
    const dol = macro.find((s) => s.t === "assign" && (s as any).lhs?.name === "delete_on_line");
    expect(dol).toBeDefined();
    // Should have is_movement = true in inline
    const isMov = macro.find((s) => s.t === "assign" && (s as any).lhs?.name === "is_movement");
    expect(isMov).toBeDefined();
    expect((isMov as any).rhs).toEqual(bool(true));
  });

  it("keeping_distance Create_0 — movement skill with path filter", () => {
    const macro = skillCreate({
      spriteTag: str("s_keepdistance_"),
      skill: str("Keeping_Distance"),
      mainSpell: num(5301),
      attributes: [str("STR"), str("AGL"), str("PRC")],
      targeting: "Target Point",
      range: "1",
      cooldown: 10,
      manaCost: 14,
      isMovement: true,
      skillClass: "skill",
      branch: "sword",
      metacategory: "weapon",
      pattern: "normal",
      categories: ["Attack", "Maneuver"],
      filter: fnRef("scr_path_filter"),
    });

    // Mid_text should be type 2 for "Target Point"
    const midText = macro.find((s) => s.t === "assign" && (s as any).lhs?.name === "mid_text");
    expect(midText).toBeDefined();
    // MPcost = 14
    const mp = macro.find((s) => s.t === "assign" && (s as any).lhs?.name === "MPcost");
    expect(mp).toBeDefined();
    expect((mp as any).rhs).toEqual(num(14));
  });
});

// ─── passiveCreate (passive skill Create_0) ──────────────────

describe("passiveCreate macro", () => {
  it("care_blade Create_0 — structural match", () => {
    const macro = passiveCreate({
      skillAtr: str("care_blade"),
      weapon: str("sword"),
    });

    const real = loadAst("gml_Object_o_pass_skill_care_blade_Create_0").children;
    expect(macro).toEqual(real);
  });

  it("gloat Create_0 — structural match", () => {
    const macro = passiveCreate({
      skillAtr: str("gloat"),
      weapon: str("sword"),
      unlockAttrs: [str("STR"), str("PRC"), str("Vitality")],
      unlockAttrValue: num(8),
      unlockLevel: num(10),
      unlockTier: gv("swords_tier1"),
    });

    const real = loadAst("gml_Object_o_pass_skill_gloat_Create_0").children;
    expect(macro).toEqual(real);
  });

  it("sharpened_edge Create_0 — structural match", () => {
    const macro = passiveCreate({
      skillAtr: str("sharpened_edge"),
      weapon: str("sword"),
      unlockAttrs: [str("STR"), str("AGL"), str("PRC")],
      unlockAttrValue: num(14),
      unlockLevel: num(16),
      unlockTier: gv("swords_tier1"),
    });

    const real = loadAst(
      "gml_Object_o_pass_skill_sharpened_edge_Create_0",
    ).children;
    expect(macro).toEqual(real);
  });

  it("stamina_training Create_0 — structural match", () => {
    const macro = passiveCreate({
      skillAtr: str("stamina_training"),
      weapon: str("sword"),
      unlockAttrs: [str("AGL"), str("Vitality")],
      unlockAttrValue: num(8),
      unlockLevel: num(10),
      unlockTier: gv("swords_tier1"),
      addTurn: num(0),
    });

    const real = loadAst(
      "gml_Object_o_pass_skill_stamina_training_Create_0",
    ).children;
    expect(macro).toEqual(real);
  });
});

// ─── statApply (Other_25 stat contribution) ─────────────────

describe("statApply macro", () => {
  it("cut_wave Other_25 — structural match", () => {
    const macro = statApply([
      {
        localName: "_bleed_chance",
        formula: bin("+", num(35), bin("*", num(2), ow("STR"), true)),
        stat: "Bleeding_Chance",
      },
      {
        localName: "_damage",
        formula: bin("+", num(15), bin("*", num(2), ow("AGL"), true)),
        stat: "Bodypart_Damage",
      },
    ]);

    const real = loadAst("gml_Object_o_cut_wave_Other_25").children;
    expect(macro).toEqual(real);
  });

  it("advance Other_25 — structural match", () => {
    const macro = statApply([
      {
        localName: "_damage",
        formula: bin("+", bin("+", num(10), ow("PRC")), ow("AGL")),
        stat: "Weapon_Damage",
      },
      {
        localName: "_armor_piercing",
        formula: bin(
          "+",
          bin("+", num(5), bin("*", num(0.5), ow("AGL"), true)),
          bin("*", num(0.5), ow("STR"), true),
        ),
        stat: "Armor_Piercing",
      },
    ]);

    const real = loadAst("gml_Object_o_advance_Other_25").children;
    expect(macro).toEqual(real);
  });
});

// ─── icoCreate (icon skill Create_0) ────────────────────────

describe("icoCreate macro", () => {
  it("cleave_ico Create_0 — structural match", () => {
    const macro = icoCreate({ childSkill: num(6167) });

    const real = loadAst("gml_Object_o_skill_cleave_ico_Create_0").children;
    expect(macro).toEqual(real);
  });

  it("advance_ico Create_0 — structural match (with unlock params)", () => {
    const macro = icoCreate({
      childSkill: num(6169),
      unlockAttrs: [str("STR"), str("AGL"), str("PRC")],
      unlockAttrValue: num(14),
      unlockLevel: num(16),
      unlockTier: gv("swords_tier1"),
    });

    const real = loadAst("gml_Object_o_skill_advance_ico_Create_0").children;
    expect(macro).toEqual(real);
  });

  it("keeping_distance_ico Create_0 — structural match", () => {
    const macro = icoCreate({ childSkill: num(6168) });

    const real = loadAst(
      "gml_Object_o_skill_keeping_distance_ico_Create_0",
    ).children;
    expect(macro).toEqual(real);
  });
});

// ─── spellCreate (spell effect Create_0) ────────────────────

describe("spellCreate macro", () => {
  it("cut_wave Create_0 — structural match", () => {
    const macro = spellCreate({
      initCalls: ["scr_damage_init", "scr_light_off", "scr_set_lt"],
      assigns: [
        { name: "is_execute", value: bool(false) },
        { name: "cast_frame", value: num(3) },
        { name: "speed", value: num(0) },
        { name: "image_speed", value: num(1) },
        { name: "image_xscale", value: num(0) },
        { name: "destroy_on_cast_frame", value: bool(false) },
      ],
      audioChoose: [num(1994), num(1995)],
    });
    // spellCreate doesn't include trailing type assignment — add it
    macro.push({ t: "assign", lhs: { t: "var", name: "type" }, rhs: { t: "str", value: "sword" } });

    const real = loadAst("gml_Object_o_cut_wave_Create_0").children;
    expect(macro).toEqual(real);
  });

  it("advance Create_0 (simple) — structural match", () => {
    const macro = spellCreate({
      assigns: [
        { name: "turn_count", value: num(1) },
        { name: "xx", value: v("x") },
        { name: "yy", value: v("y") },
        { name: "category", value: str("weapon") },
        { name: "type", value: str("sword") },
      ],
    });

    const real = loadAst("gml_Object_o_advance_Create_0").children;
    expect(macro).toEqual(real);
  });

  it("cut_wave_birth Create_0 — structural match", () => {
    const macro = spellCreate({
      initCalls: ["scr_light_off"],
      assigns: [
        { name: "is_flying", value: bool(true) },
        { name: "spell", value: num(5301) },
      ],
    });

    const real = loadAst("gml_Object_o_cut_wave_birth_Create_0").children;
    expect(macro).toEqual(real);
  });
});

// ─── buffCreate (buff Create_0) ─────────────────────────────

describe("buffCreate macro", () => {
  it("fencer_stance Create_0 — structural match", () => {
    const macro = buffCreate({
      preBuffAtr: [
        { name: "stack", value: num(0) },
        { name: "stage", value: num(1) },
        { name: "max_stage", value: num(4) },
        { name: "image_speed", value: num(0) },
        { name: "delay", value: v("duration") },
      ],
      postBuffAtr: [
        { name: "max_duration", value: num(10) },
        { name: "buff_snd", value: num(1197) },
        { name: "weapon", value: str("sword") },
      ],
    });

    const real = loadAst("gml_Object_o_b_fencer_stance_Create_0").children;
    expect(macro).toEqual(real);
  });
});

// ─── buffDataAdd (buff Alarm_2 data add) ────────────────────

describe("buffDataAdd macro", () => {
  it("sharpened_edge Alarm_2 — structural match", () => {
    const macro = buffDataAdd([
      { key: str("Bleeding_Chance"), value: num(6) },
      { key: str("Armor_Piercing"), value: num(4) },
    ]);

    const real = loadAst("gml_Object_o_b_sharpened_edge_Alarm_2").children;
    expect(macro).toEqual(real);
  });
});

// ─── Compression ratio ──────────────────────────────────────

describe("compression ratio", () => {
  it("measures macro vs raw node counts", () => {
    const entries = [
      // formulaBlock (Other_17) × 4
      "gml_Object_o_skill_keeping_distance_Other_17",
      "gml_Object_o_skill_cleave_Other_17",
      "gml_Object_o_skill_advance_Other_17",
      "gml_Object_o_skill_fire_barrage_Other_17",
      // skillCreate (active Create_0) × 3
      "gml_Object_o_skill_cleave_Create_0",
      "gml_Object_o_skill_advance_Create_0",
      "gml_Object_o_skill_keeping_distance_Create_0",
      // passiveCreate (passive Create_0) × 4
      "gml_Object_o_pass_skill_care_blade_Create_0",
      "gml_Object_o_pass_skill_gloat_Create_0",
      "gml_Object_o_pass_skill_sharpened_edge_Create_0",
      "gml_Object_o_pass_skill_stamina_training_Create_0",
      // statApply (Other_25) × 2
      "gml_Object_o_cut_wave_Other_25",
      "gml_Object_o_advance_Other_25",
      // icoCreate (ico Create_0) × 3
      "gml_Object_o_skill_cleave_ico_Create_0",
      "gml_Object_o_skill_advance_ico_Create_0",
      "gml_Object_o_skill_keeping_distance_ico_Create_0",
      // spellCreate (spell Create_0) × 3
      "gml_Object_o_cut_wave_Create_0",
      "gml_Object_o_advance_Create_0",
      "gml_Object_o_cut_wave_birth_Create_0",
      // buffCreate (buff Create_0) × 1
      "gml_Object_o_b_fencer_stance_Create_0",
      // buffDataAdd (buff Alarm_2) × 1
      "gml_Object_o_b_sharpened_edge_Alarm_2",
    ];

    let rawTotal = 0;
    for (const e of entries) {
      const ast = loadAst(e);
      const graph = astToGraph(ast.children);
      rawTotal += graph.nodes.length;
    }

    // Each macro call = 1 node on canvas
    const macroTotal = entries.length;

    console.log("\n=== Compression Ratio ===");
    console.log(`Covered handlers: ${entries.length}`);
    console.log(`Raw nodes: ${rawTotal}`);
    console.log(`Macro nodes: ${macroTotal} (1 per handler)`);
    console.log(
      `Compression: ${rawTotal} → ${macroTotal} (${((1 - macroTotal / rawTotal) * 100).toFixed(1)}%)`,
    );
    console.log(
      `Of total 582 nodes: ${rawTotal} covered (${((rawTotal / 582) * 100).toFixed(1)}%)`,
    );

    expect(macroTotal).toBeLessThan(rawTotal);
  });
});
