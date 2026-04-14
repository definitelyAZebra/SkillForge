/**
 * Cleave — ground truth fixture for codegen verification.
 *
 * This SkillFile is hand-written to match the datamine's original GML.
 * CSV row: ["Cleave", "o_cut_wave_birth", "Target Area", "1", "8", "10", ...]
 */

import type { SkillFile } from "../schema";
import { lit, ref, binop } from "../schema";

export const cleaveFixture: SkillFile = {
  $schema: "skillforge",
  version: 1,
  data: {
    meta: {
      name: "cleave",
      displayName: "Cleave",
      description: "",
    },
    skill: {
      type: "active",
      skillParent: "o_skill",
      spriteName: "s_skills_cleave",
      csv: {
        target: "Target Area",
        range: 1,
        cooldown: 8,
        mpCost: 10,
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
        {
          stat: "Bodypart_Damage",
          expr: binop("+", lit(15), binop("*", lit(2), ref("owner.AGL"))),
        },
        {
          stat: "Bleeding_Chance",
          expr: binop("+", lit(35), binop("*", lit(2), ref("owner.STR"))),
        },
        {
          stat: "CTA",
          expr: binop("*", lit(0.75), ref("owner.PRC")),
        },
      ],
      spell: {
        parent: "o_aoe_spell_animated",
        category: "attack",
        effects: [{ kind: "weapon_attack", weaponType: "sword" }],
      },
    },
  },
};
