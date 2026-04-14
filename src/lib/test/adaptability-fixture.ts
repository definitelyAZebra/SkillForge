/**
 * Adaptability — passive skill fixture for codegen verification.
 *
 * Simple passive: formula-only, no custom events.
 * Based on datamine o_pass_skill_adaptability (Combat Mastery tree).
 *
 * Other_17 pattern: is_open guard → ds_map_replace → event_inherited()
 */

import type { SkillFile } from "../schema";
import { lit } from "../schema";

export const adaptabilityFixture: SkillFile = {
  $schema: "skillforge",
  version: 1,
  data: {
    meta: {
      name: "adaptability",
      displayName: "Adaptability",
      description: "",
    },
    skill: {
      type: "passive",
      unlock: {
        tier: 1,
        levelRequired: 0,
        attributeRequirements: {},
        prerequisiteSkills: [],
      },
      formulas: [
        { stat: "Max_HP", expr: lit(10) },
        { stat: "Max_MP", expr: lit(10) },
      ],
    },
  },
};
