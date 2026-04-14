/**
 * E2E Test: Generate a complete CSX injection script from a test project.
 * Run: npx tsx scripts/e2e-generate-csx.ts
 * Output: e2e_test_inject.csx
 */
import { createProject, createActiveSkill, createBuff } from "../src/lib/schema/defaults.js";
import { lit, ref, binop } from "../src/lib/schema/expr.js";
import { buildProjectInjection, generateCsx } from "../src/lib/codegen/generate-csx.js";
import type { ActiveSkill, BuffData } from "../src/lib/schema/skill.js";
import { writeFileSync } from "fs";

// ── Build a test project ─────────────────────────────────

const project = createProject("e2e_test");
project.data.meta.displayName = "E2E Test Mod";
project.data.meta.author = "SkillForge";
project.data.meta.description = "E2E verification skill";

// ── Add a Cleave-like skill ──────────────────────────────

const skillFile = createActiveSkill("test_slash");
const sp = skillFile.data;
sp.meta.displayName = "Test Slash";
sp.meta.description = "A test skill for E2E verification.";

const skill = sp.skill as ActiveSkill;
skill.skillParent = "o_skill";
skill.csv.target = "Target Area";
skill.csv.range = 1;
skill.csv.cooldown = 6;
skill.csv.mpCost = 8;
skill.csv.aoeLength = 1;
skill.csv.aoeWidth = 3;
skill.csv.pattern = "normal";
skill.csv.class = "skill";
skill.csv.startcast = "s_cleavecast_";
skill.csv.branch = "sword";
skill.csv.metacategory = "weapon";
skill.csv.isAttack = true;

// Other_17 formulas
skill.formulas = [
  { stat: "Weapon_Damage", expr: binop("+", lit(10), binop("*", lit(2), ref("owner.STR"))) },
  { stat: "Bleeding_Chance", expr: binop("+", lit(20), binop("*", lit(3), ref("owner.AGL"))) },
];

// Spell config
skill.spell.parent = "o_aoe_spell_animated";
skill.spell.castFrame = 3;
skill.spell.sound = 1118;
skill.spell.effects = [
  { kind: "weapon_attack", weaponType: "sword", hitAnimation: 0, createImpact: true },
  { kind: "chance_effect", chance: lit(30), resistance: "Knockback_Resistance", effect: "o_db_stagger", duration: lit(2) },
];

// Unlock
skill.unlock.tier = 1;
skill.unlock.levelRequired = 1;

project.data.skills.push(sp);

// ── Add a simple buff ────────────────────────────────────

const buffFile = createBuff("test_slash_buff");
const bp = buffFile.data;
bp.meta.displayName = "Test Slash Buff";

const buff: BuffData = bp.buff;
buff.buffParent = "o_buff_stage";
buff.maxDuration = 5;
buff.maxStage = 3;
buff.stack = 0;
buff.statModifiers = [
  { stat: "Weapon_Damage", expr: binop("*", lit(5), ref("stage")) },
  { stat: "Crit_Chance", expr: binop("*", lit(3), ref("stage")) },
];

project.data.buffs.push(bp);

// ── Generate CSX ─────────────────────────────────────────

const injection = buildProjectInjection(project.data);
const csx = generateCsx(injection);

writeFileSync("e2e_test_inject.csx", csx, "utf-8");
console.log("✅ Generated e2e_test_inject.csx");
console.log(`   Objects: ${injection.objects.length}`);
console.log(`   Events: ${injection.events.length}`);
console.log(`   CSV rows: ${injection.csvRows?.length ?? 0}`);
console.log(`   Text entries: ${injection.textEntries?.length ?? 0}`);
console.log(`   Script size: ${csx.length} chars`);
