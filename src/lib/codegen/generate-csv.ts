/**
 * Generate a CSV row matching skills_stat_csv.json format.
 *
 * Column layout (29 columns, all strings):
 *   [0]  name           — skill name (e.g. "Cleave")
 *   [1]  Object         — spell birth object (e.g. "o_cut_wave_birth")
 *   [2]  Target         — "No Target" | "Target Object" | "Target Point" | "Target Area" | "Target Ally"
 *   [3]  Range          — number | "vis" | "range"
 *   [4]  KD             — cooldown
 *   [5]  MP             — mp cost
 *   [6]  is_moving_zone — 0/1
 *   [7]  Duration       — duration
 *   [8]  AOE_Lenght     — yes, typo is in original
 *   [9]  AOE_Width
 *   [10] is_movement    — 0/1
 *   [11] Pattern        — normal/circle/pyramid/line/five/pyramid_shift
 *   [12] Validators     — always empty
 *   [13] Class          — skill/spell/attack
 *   [14] Bonus_Range    — 0/1
 *   [15] Starcast       — sprite tag
 *   [16] Branch         — sword/axes/pyromancy/...
 *   [17] is_knockback   — 0/1
 *   [18] Crime          — empty or 1
 *   [19] metacategory   — weapon/utility/sorcery
 *   [20] FMB            — number
 *   [21] AP             — 0/x/number
 *   [22] Attack         — 0/1 or empty
 *   [23] Stance         — 0/1 or empty
 *   [24] Charge         — 0/1 or empty
 *   [25] Maneuver       — 0/1 or empty
 *   [26] Spell          — 0/1 or empty
 *   [27] Tags           — comma-separated
 *   [28] (empty)        — trailing column
 */

import type { CsvParams } from "../schema";

function boolToFlag(v: boolean): string {
  return v ? "1" : "";
}

function boolToNum(v: boolean): string {
  return v ? "1" : "0";
}

export function generateCsvRow(
  skillName: string,
  spellBirthObject: string,
  csv: CsvParams,
): string[] {
  return [
    skillName,                              // [0]
    spellBirthObject,                       // [1] Object
    csv.target,                             // [2] Target
    String(csv.range),                      // [3] Range
    String(csv.cooldown),                   // [4] KD
    String(csv.mpCost),                     // [5] MP
    boolToNum(csv.isMovingZone),            // [6] is_moving_zone
    String(csv.duration),                   // [7] Duration
    String(csv.aoeLength),                  // [8] AOE_Lenght
    String(csv.aoeWidth),                   // [9] AOE_Width
    boolToNum(csv.isMovement),              // [10] is_movement
    csv.pattern,                            // [11] Pattern
    "",                                     // [12] Validators
    csv.class,                              // [13] Class
    boolToNum(csv.canScaleRange),           // [14] Bonus_Range
    csv.startcast,                          // [15] Starcast
    csv.branch === "none" ? "" : csv.branch, // [16] Branch — "none" maps to empty
    boolToNum(csv.isKnockback),             // [17] is_knockback
    csv.isCrime ? "1" : "",                 // [18] Crime — empty when false
    csv.metacategory,                       // [19] metacategory
    String(csv.fmb),                        // [20] FMB
    csv.armorPiercing === "x" ? "x" : String(csv.armorPiercing), // [21] AP
    boolToFlag(csv.isAttack),               // [22] Attack
    boolToFlag(csv.isStance),               // [23] Stance
    boolToFlag(csv.isCharge),               // [24] Charge
    boolToFlag(csv.isManeuver),             // [25] Maneuver
    boolToFlag(csv.isSpell),                // [26] Spell
    csv.tags.join(","),                     // [27] Tags
    "",                                     // [28] trailing
  ];
}
