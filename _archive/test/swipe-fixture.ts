/**
 * Swipe — ground truth fixture for full-chain codegen verification.
 *
 * Covers: skill + ico + Other_17 + spell Create_0 + birth Create_0 + spell Other_10 + spell Destroy_0
 * CSV row: ["Swipe", "o_swipe_birth", "Target Area", "1", "4", "0", ...]
 */

import type { SkillFile } from "../schema";
import { lit, ref, binop } from "../schema";

export const swipeFixture: SkillFile = {
  $schema: "skillforge",
  version: 1,
  data: {
    meta: {
      name: "swipe",
      displayName: "Swipe",
      description: "",
    },
    skill: {
      type: "active",
      skillParent: "o_skill",
      csv: {
        target: "Target Area",
        range: 1,
        cooldown: 4,
        mpCost: 0,
        isMovingZone: false,
        duration: 0,
        aoeLength: 1,
        aoeWidth: 3,
        isMovement: false,
        pattern: "normal",
        class: "skill",
        canScaleRange: false,
        startcast: "",
        branch: "2hsword",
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
          stat: "Knockback_Chance",
          expr: binop("+", lit(80), binop("*", lit(2), ref("owner.STR"))),
        },
      ],
      spell: {
        parent: "o_aoe_spell_animated",
        category: "attack",
        speed: 0,
        castFrame: 2,
        destroyOnCastFrame: false,
        sound: 1925,
        effects: [
          {
            kind: "weapon_attack",
            weaponType: "2hsword",
            hitAnimation: 1750,
            createImpact: true,
          },
        ],
      },
    },
  },
};
