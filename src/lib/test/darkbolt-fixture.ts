/**
 * Darkbolt — magic damage validation fixture.
 *
 * Necromancy projectile with:
 *   - Magic scaling Other_17 formulas (binop, math expressions)
 *   - Unholy magic_damage in spell Other_10
 *   - CSV row verified against datamine
 *
 * Ground truth: stoneshard_datamine/output/CodeEntries/gml_Object_o_skill_darkbolt_*
 * Spell object: o_darkball (projectile, o_shell_damage subclass)
 */

import type { SkillFile } from "../schema";
import { lit, ref, binop, call } from "../schema";

export const darkboltFixture: SkillFile = {
  $schema: "skillforge",
  version: 1,
  data: {
    meta: {
      name: "darkbolt",
      displayName: "Darkbolt",
      description: "Necromancy projectile that drains MP",
    },
    skill: {
      type: "active",
      skillParent: "o_skill",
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
        canScaleRange: true,
        startcast: "",
        branch: "necromancy",
        isKnockback: false,
        isCrime: false,
        metacategory: "",
        fmb: 13,
        armorPiercing: 66,
        isAttack: false,
        isStance: false,
        isCharge: false,
        isManeuver: false,
        isSpell: true,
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
          stat: "Hit_Chance",
          // 75 + 1.5 * owner.PRC
          expr: binop("+", lit(75), binop("*", lit(1.5), ref("owner.PRC"))),
        },
        {
          stat: "Unholy_Damage",
          // (9 * owner.Magic_Power) / 100
          expr: binop("/", binop("*", lit(9), ref("owner.Magic_Power")), lit(100)),
        },
      ],
      spell: {
        parent: "o_shell_damage",
        category: "spell",
        speed: 10,
        effects: [
          { kind: "magic_damage", damages: { Unholy: lit(9) } },
        ],
        sound: 1958,
        castFrame: 4,
      },
    },
  },
};
