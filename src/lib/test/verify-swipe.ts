/**
 * Full-chain codegen verification: Swipe (skill + spell + birth + destroy)
 *
 * Run with: npx tsx src/lib/test/verify-swipe.ts
 */

import { generateSkill } from "../codegen";
import { swipeFixture } from "./swipe-fixture";

// ── Ground truth from datamine (player-relevant, enemy branches stripped) ──

const GROUND_TRUTH: Record<string, string> = {
  // Other_17: 1 formula
  "gml_Object_o_skill_swipe_Other_17.gml": [
    "if (instance_exists(owner))",
    "{",
    "    ds_map_replace(data, \"Knockback_Chance\", 80 + 2 * owner.STR);",
    "}",
    "event_inherited();",
  ].join("\n"),

  // Other_13: inherited
  "gml_Object_o_skill_swipe_Other_13.gml": "event_inherited();",

  // Spell Create_0
  "gml_Object_o_swipe_Create_0.gml": [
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

  // Birth Create_0
  "gml_Object_o_swipe_birth_Create_0.gml": [
    "event_inherited();",
    "scr_light_off();",
    "is_flying = true;",
    "spell = o_swipe;",
  ].join("\n"),

  // Spell Other_10: weapon_attack with hit animation + impact
  "gml_Object_o_swipe_Other_10.gml": [
    "if (!instance_exists(owner))",
    "{",
    "    exit;",
    "}",
    "var hit = 0;",
    "if (target.object_index != o_skill_aoe_zone)",
    "{",
    "    with (owner)",
    "    {",
    "        hit = scr_skill_attack(\"2hsword\");",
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

  // Spell Destroy_0
  "gml_Object_o_swipe_Destroy_0.gml": [
    "if (is_player(owner))",
    "{",
    "    scr_allturn();",
    "}",
  ].join("\n"),
};

// ── Run codegen ─────────────────────────────────────────────

const results = generateSkill(swipeFixture);

console.log("=== Generated files ===\n");
for (const r of results) {
  console.log(`--- ${r.filename} ---`);
  console.log(r.code);
  console.log();
}

// ── Diff against ground truth ───────────────────────────────

console.log("=== Verification ===\n");

let allPassed = true;

for (const [filename, expected] of Object.entries(GROUND_TRUTH)) {
  const generated = results.find((r) => r.filename === filename);
  if (!generated) {
    console.log(`FAIL: ${filename} — not generated`);
    allPassed = false;
    continue;
  }

  if (generated.code === expected) {
    console.log(`PASS: ${filename}`);
  } else {
    console.log(`FAIL: ${filename}`);
    const expLines = expected.split("\n");
    const gotLines = generated.code.split("\n");
    const maxLen = Math.max(expLines.length, gotLines.length);
    for (let i = 0; i < maxLen; i++) {
      const e = expLines[i] ?? "<missing>";
      const g = gotLines[i] ?? "<missing>";
      const marker = e === g ? " " : "!";
      if (e !== g) {
        console.log(`  ${marker} L${i + 1}:`);
        console.log(`    expected: |${e}|`);
        console.log(`    got:      |${g}|`);
      }
    }
    allPassed = false;
  }
}

// Check for unexpected extra files
const truthFiles = new Set(Object.keys(GROUND_TRUTH));
for (const r of results) {
  if (!truthFiles.has(r.filename)) {
    console.log(`INFO: ${r.filename} — generated but not in ground truth (OK)`);
  }
}

console.log();
if (allPassed) {
  console.log("✓ All verifications passed!");
} else {
  console.log("✗ Some verifications failed.");
  process.exit(1);
}
