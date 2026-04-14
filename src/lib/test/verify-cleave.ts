/**
 * Codegen verification: generate Cleave GML and diff against datamine ground truth.
 *
 * Run with: npx tsx src/lib/test/verify-cleave.ts
 */

import { generateSkill } from "../codegen";
import { cleaveFixture } from "./cleave-fixture";

// ── Ground truth from datamine ──────────────────────────────

const GROUND_TRUTH: Record<string, string> = {
  "gml_Object_o_skill_cleave_Other_17.gml": [
    "if (instance_exists(owner))",
    "{",
    "    ds_map_replace(data, \"Bodypart_Damage\", 15 + 2 * owner.AGL);",
    "    ds_map_replace(data, \"Bleeding_Chance\", 35 + 2 * owner.STR);",
    "    ds_map_replace(data, \"CTA\", 0.75 * owner.PRC);",
    "}",
    "event_inherited();",
  ].join("\n"),

  "gml_Object_o_skill_cleave_Other_13.gml": "event_inherited();",
};

// ── Run codegen ─────────────────────────────────────────────

const results = generateSkill(cleaveFixture);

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
    console.log("  Expected:");
    for (const line of expected.split("\n")) {
      console.log(`    |${line}|`);
    }
    console.log("  Got:");
    for (const line of generated.code.split("\n")) {
      console.log(`    |${line}|`);
    }
    allPassed = false;
  }
}

console.log();
if (allPassed) {
  console.log("✓ All verifications passed!");
} else {
  console.log("✗ Some verifications failed.");
  process.exit(1);
}
