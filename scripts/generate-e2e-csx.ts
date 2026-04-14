/**
 * Generate a complete 7-phase E2E test CSX file.
 *
 * Usage: npx tsx scripts/generate-e2e-csx.ts
 * Output: e2e_test_inject.csx
 */

import { writeFileSync } from "fs";
import { buildProjectInjection, generateCsx } from "../src/lib/codegen";
import type { ProjectData } from "../src/lib/schema/skill";
import { lit, ref, binop } from "../src/lib/schema/expr";

const project: ProjectData = {
  meta: { name: "test_mod", displayName: "Test Mod", description: "E2E validation" },
  skills: [
    {
      meta: { name: "test_slash", displayName: "Test Slash", description: "A test melee skill." },
      skill: {
        type: "active",
        skillParent: "o_skill",
        spriteName: "s_skills_cleave",
        csv: {
          target: "Target Area",
          range: 1,
          cooldown: 6,
          mpCost: 8,
          isMovingZone: false,
          duration: 0,
          aoeLength: 1,
          aoeWidth: 3,
          isMovement: false,
          pattern: "normal",
          class: "skill",
          canScaleRange: false,
          startcast: "s_cleavecast_",
          branch: "sword",
          isKnockback: false,
          isCrime: false,
          metacategory: "weapon",
          fmb: 0,
          armorPiercing: 0,
          isAttack: true,
          isStance: false,
          isCharge: false,
          isManeuver: false,
          isSpell: false,
          tags: [],
        },
        unlock: {
          tier: 1,
          levelRequired: 1,
          attributeRequirements: {},
          prerequisiteSkills: [],
        },
        formulas: [
          { stat: "Weapon_Damage", expr: binop("+", lit(10), binop("*", lit(2), ref("owner.STR"))) },
          { stat: "Bleeding_Chance", expr: binop("+", lit(20), binop("*", lit(3), ref("owner.AGL"))) },
        ],
        spell: {
          parent: "o_aoe_spell_animated",
          spriteName: "s_Cleave",
          birthSpriteName: "s_cleavecast_cast",
          category: "attack",
          castFrame: 3,
          sound: 1118,
          effects: [
            { kind: "weapon_attack", weaponType: "sword" },
            {
              kind: "apply_buff",
              buffRef: "o_b_test_buff",
              duration: lit(5),
              target: "owner" as const,
            },
            {
              kind: "chance_effect",
              chance: lit(30),
              resistance: "Knockback_Resistance",
              effect: "o_db_stagger",
              duration: lit(2),
              target: "target",
            },
          ],
        },
      },
    },
    {
      meta: { name: "test_bolt", displayName: "Test Bolt", description: "A test magic skill." },
      skill: {
        type: "active",
        skillParent: "o_skill",
        spriteName: "s_skills_ball_lighting",
        csv: {
          target: "Target Object",
          range: 6,
          cooldown: 3,
          mpCost: 13,
          isMovingZone: false,
          duration: 0,
          aoeLength: 0,
          aoeWidth: 0,
          isMovement: false,
          pattern: "normal",
          class: "spell",
          canScaleRange: false,
          startcast: "",
          branch: "necromancy",
          isKnockback: false,
          isCrime: false,
          metacategory: "",
          fmb: 0,
          armorPiercing: 0,
          isAttack: false,
          isStance: false,
          isCharge: false,
          isManeuver: false,
          isSpell: true,
          tags: [],
        },
        unlock: {
          tier: 2,
          levelRequired: 5,
          attributeRequirements: { WIL: 8 },
          prerequisiteSkills: [],
        },
        formulas: [
          { stat: "Hit_Chance", expr: binop("+", lit(90), binop("*", lit(2), ref("owner.PRC"))) },
          { stat: "Unholy_Damage", expr: binop("+", lit(9), binop("*", lit(0.6), ref("owner.Magic_Power"))) },
        ],
        spell: {
          parent: "o_shell_damage",
          spriteName: "s_balllighting_start",
          birthSpriteName: "s_balllighting_cast_cast",
          category: "attack",
          castFrame: 4,
          speed: 10,
          sound: 1958,
          effects: [
            { kind: "magic_damage", damages: { Unholy: lit(9) } },
          ],
        },
      },
    },
    // ── Passive: simple stat stick (tier 1) ──
    {
      meta: { name: "test_tough", displayName: "Test Toughness", description: "A test passive skill." },
      skill: {
        type: "passive" as const,
        unlock: {
          tier: 1,
          levelRequired: 0,
          attributeRequirements: {},
          prerequisiteSkills: [],
        },
        spriteName: "s_passive_adaptability",
        formulas: [
          { stat: "max_hp", expr: lit(15) },
          { stat: "max_mp", expr: lit(10) },
          { stat: "Fortitude", expr: lit(5) },
        ],
      },
    },
    // ── Passive: complex with custom event (tier 2) ──
    {
      meta: { name: "test_fury", displayName: "Test Fury", description: "A test passive with on-kill hook." },
      skill: {
        type: "passive" as const,
        unlock: {
          tier: 2,
          levelRequired: 3,
          attributeRequirements: { STR: 10 },
          prerequisiteSkills: [],
        },
        spriteName: "s_passive_anticipation",
        weapon: "sword",
        formulas: [
          { stat: "CRT", expr: lit(5) },
        ],
        events: {
          onKill: [
            "if (is_open)",
            "{",
            '    show_debug_message("[SkillForge] test_fury onKill triggered");',
            "}",
          ].join("\n"),
        },
      },
    },
  ],
  buffs: [
    {
      meta: { name: "test_buff", displayName: "Test Buff", description: "" },
      buff: {
        buffParent: "o_buff_stage",
        spriteName: "s_skills_steelfeast",
        maxDuration: 5,
        maxStage: 3,
        stack: 0,
        statModifiers: [
          { stat: "Weapon_Damage", expr: binop("*", lit(5), ref("stage")) },
          { stat: "CRT", expr: binop("*", lit(3), ref("stage")) },
        ],
      },
    },
  ],
  trees: [
    {
      meta: { name: "test_combat", displayName: "Test Combat" },
      tree: {
        parentCategory: "weapon",
        nodes: [
          { ref: { type: "project", skillName: "test_slash" }, varName: "_test_slash" },
          { ref: { type: "project", skillName: "test_bolt" }, varName: "_test_bolt" },
          { ref: { type: "project", skillName: "test_tough" }, varName: "_test_tough" },
          { ref: { type: "project", skillName: "test_fury" }, varName: "_test_fury" },
        ],
        dependencies: [
          { from: 2, to: 3 },  // test_tough is prereq for test_fury
        ],
      },
    },
  ],
};

const injection = buildProjectInjection(project);
const csx = generateCsx(injection);

writeFileSync("e2e_test_inject.csx", csx, "utf-8");
console.log(`Written e2e_test_inject.csx (${csx.split("\n").length} lines)`);
console.log("Phases present:");
for (const m of csx.matchAll(/═══ (Phase \d[^═]*) ═══/g)) {
  console.log(`  ${m[1].trim()}`);
}
if (csx.includes("Phase 7A")) console.log("  Phase 7A: Tier init");
if (csx.includes("Phase 7B")) console.log("  Phase 7B: Character registration");
