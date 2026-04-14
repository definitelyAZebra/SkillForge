/**
 * Last Effort — complex passive fixture for codegen verification.
 *
 * Tests: custom statRecalc, weapon restriction, on-kill hook,
 * tier 2 unlock, attribute requirements.
 * Based on datamine o_pass_skill_last_effort (Combat Mastery tree).
 */

import type { SkillFile } from "../schema";

export const lastEffortFixture: SkillFile = {
  $schema: "skillforge",
  version: 1,
  data: {
    meta: {
      name: "last_effort",
      displayName: "Last Effort",
      description: "",
    },
    skill: {
      type: "passive",
      unlock: {
        tier: 2,
        levelRequired: 3,
        attributeRequirements: { STR: 15 },
        prerequisiteSkills: [],
      },
      weapon: "sword",
      formulas: [],
      events: {
        statRecalc: [
          "if (is_open)",
          "{",
          "    var _pct = scr_percent_hp(owner);",
          '    if (_pct < 0.33)',
          "    {",
          '        ds_map_replace(data, "Crit_Chance", 15);',
          '        ds_map_replace(data, "CRT_Damage", 25);',
          "    }",
          "}",
          "event_inherited();",
        ].join("\n"),
        onKill: [
          "if (is_open)",
          "{",
          "    scr_restore_mp(owner, 5);",
          "}",
        ].join("\n"),
      },
    },
  },
};
