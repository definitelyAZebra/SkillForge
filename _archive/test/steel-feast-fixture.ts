/**
 * Steel Feast buff fixture — arc_cleave's stance buff.
 *
 * Ground truth:
 *   Object: o_b_steel_feast (ID 6026)
 *   Parent: o_buff_stance
 *   Events: Create_0, Other_15, Other_14, Other_10, Alarm_2, Other_20, Other_21
 *
 * Create_0:
 *   event_inherited(); scr_buff_atr(); stack=1; stage=1; max_stage=4;
 *   buff_snd=1206; max_duration=10; attack_count=0; weapon="2hsword";
 *
 * Other_15 (stat modifiers, all linear in stage):
 *   ds_map_clear(other.data);
 *   Hit_Chance = 5 * stage, CRT = 3 * stage, CTA = 5 * stage, FMB = -4 * stage
 *
 * Other_14 (on-hit stage increment):
 *   stage++; event_inherited();
 *
 * Other_20 (pre-attack: attack counter + stagger on 3rd hit):
 *   weapon type check + attack_count++ + Stagger_Chance=100 every 3 hits
 *
 * Other_21 (visual animation on owner):
 *   scr_guiAnimation_ext on owner
 *
 * Alarm_2 (stage reset):
 *   stage=1; event_inherited(); event_user(11) if !is_load
 */

import type { BuffFile } from "../schema/skill";
import { lit, ref, binop } from "../schema/expr";

export const steelFeastFixture: BuffFile = {
  $schema: "skillforge-buff",
  version: 1,
  data: {
    meta: {
      name: "steel_feast",
      displayName: "Steel Feast",
      description: "A stance buff that increases combat stats with each stage.",
    },
    buff: {
      buffParent: "o_buff_stance",
      spriteName: "s_skills_steelfeast",
      maxDuration: 10,
      maxStage: 4,
      stack: 1,
      sound: 1206,
      weapon: "2hsword",
      clearDataMap: true,
      behaviors: [
        { kind: "stage_scaling_stat", stat: "Hit_Chance", expr: binop("*", lit(5), ref("stage")) },
        { kind: "stage_scaling_stat", stat: "CRT", expr: binop("*", lit(3), ref("stage")) },
        { kind: "stage_scaling_stat", stat: "CTA", expr: binop("*", lit(5), ref("stage")) },
        { kind: "stage_scaling_stat", stat: "FMB", expr: binop("*", lit(-4), ref("stage")) },
      ],
      customEvents: {
        Other_20: [
          "event_inherited();",
          'if (scr_is_weapon_type_any_hand(weapon) || !is_player(target))',
          '{',
          '    with (target)',
          '    {',
          '        if (!force_attack)',
          '        {',
          '            scr_guiAnimation_ext(x, y, 334, 1, 1, 1, 16777215, 0);',
          '        }',
          '    }',
          '    attack_count++;',
          '    if (attack_count == 3)',
          '    {',
          '        with (target)',
          '        {',
          '            Stagger_Chance = 100;',
          '        }',
          '        attack_count = 0;',
          '    }',
          '}',
        ].join("\n"),
        Other_21: [
          "event_inherited();",
          "with (owner)",
          "{",
          "    scr_guiAnimation_ext(x, y, 332, 1, 1);",
          "}",
        ].join("\n"),
        Alarm_2: [
          "stage = 1;",
          "event_inherited();",
          "if (!is_load)",
          "{",
          "    event_user(11);",
          "}",
        ].join("\n"),
      },
    },
  },
};
