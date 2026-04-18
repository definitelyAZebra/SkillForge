/**
 * Raw AST coverage tests — verifies that builder helpers can reproduce
 * every handler in the sword tree that isn't covered by a macro.
 *
 * These tests verify structural understanding of each handler and ensure
 * our builder vocabulary covers all GML constructs in the skill tree.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import type { GmlBlock } from "../codegen/gml-ast";
import {
  num,
  str,
  bool,
  v,
  gv,
  ow,
  dot,
  bin,
  call,
  assign,
  block,
  ifStmt,
  withStmt,
  compound,
  postfix,
  unary,
  exitStmt,
  gmlMacro,
  lv,
  shortCircuit,
  otherVar,
  forLoop,
  idx,
  fnRef,
  varDecl,
  arrayInit,
  breakStmt,
  scopedVar,
  guardBothExist,
  distanceCheck,
  chargeMove,
  meleeAttackBlock,
  playerUIRefresh,
  chargeHandler,
  triggerPassive,
  triggerBuff,
  meleeStrike,
  skillAttack,
  hitVfx,
  tempEffect,
  tempEffectSelf,
  projectileAttack,
  combatImpact,
  hitDisplacement,
} from "../macros";
import { assembleEvent } from "../codegen/assemble-event";

const DATAMINE = join(
  __dirname,
  "../../../../stoneshard_datamine/output/0.9.4.16",
);

function loadAst(entry: string): GmlBlock {
  return JSON.parse(
    readFileSync(join(DATAMINE, "AST", `${entry}.json`), "utf-8"),
  );
}

// ─── Tiny boilerplate (1-4 nodes) ────────────────────────────

describe("tiny boilerplate handlers", () => {
  it("event_inherited only — cleave Other_13", () => {
    const ast = [call("event_inherited")];
    expect(ast).toEqual(
      loadAst("gml_Object_o_skill_cleave_Other_13").children,
    );
  });

  it("event_inherited only — advance Other_13", () => {
    const ast = [call("event_inherited")];
    expect(ast).toEqual(
      loadAst("gml_Object_o_skill_advance_Other_13").children,
    );
  });

  it("event_inherited only — keeping_distance Other_11", () => {
    const ast = [call("event_inherited")];
    expect(ast).toEqual(
      loadAst("gml_Object_o_skill_keeping_distance_Other_11").children,
    );
  });

  it("event_inherited only — keeping_distance Other_13", () => {
    const ast = [call("event_inherited")];
    expect(ast).toEqual(
      loadAst("gml_Object_o_skill_keeping_distance_Other_13").children,
    );
  });

  it("event_inherited only — b_sharpened_edge Create_0", () => {
    const ast = [call("event_inherited")];
    expect(ast).toEqual(
      loadAst("gml_Object_o_b_sharpened_edge_Create_0").children,
    );
  });

  it("empty — b_sharpened_edge Other_10", () => {
    const ast: any[] = [];
    expect(ast).toEqual(
      loadAst("gml_Object_o_b_sharpened_edge_Other_10").children,
    );
  });

  it("excess_heat Other_16 — event_inherited + is_next_turn = true", () => {
    const ast = [
      call("event_inherited"),
      assign(v("is_next_turn"), bool(true)),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_pass_skill_excess_heat_Other_16").children,
    );
  });

  it("fencer_stance Other_14 — stage++ + event_inherited", () => {
    const ast = [postfix("++", v("stage")), call("event_inherited")];
    expect(ast).toEqual(
      loadAst("gml_Object_o_b_fencer_stance_Other_14").children,
    );
  });

  it("cut_wave Destroy_0 — if(is_player(owner)) scr_allturn()", () => {
    const ast = [
      ifStmt(call("is_player", v("owner")), block(call("scr_allturn"))),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_cut_wave_Destroy_0").children,
    );
  });

  it("gloat Other_19 — event_inherited + if(!is_open) exit", () => {
    const ast = [
      call("event_inherited"),
      ifStmt(unary("!", v("is_open")), block(exitStmt)),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_pass_skill_gloat_Other_19").children,
    );
  });
});

// ─── Small handlers (3-10 nodes) ─────────────────────────────

describe("small handlers", () => {
  it("fencer_stance Other_21 — event_inherited + with(owner) guiAnimation", () => {
    const ast = [
      call("event_inherited"),
      withStmt(
        v("owner"),
        call("scr_guiAnimation_ext", v("x"), v("y"), num(287), num(1), num(1)),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_b_fencer_stance_Other_21").children,
    );
  });

  it("keeping_distance Other_19 — with(o_player) setside + tile indicator", () => {
    const ast = [
      withStmt(gmlMacro("o_player"), call("scr_setside", num(6939))),
      withStmt(
        gmlMacro("o_skill_tile_indicator"),
        assign(v("sprite_index"), gmlMacro("s_tile_indicator_white")),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_skill_keeping_distance_Other_19").children,
    );
  });

  it("cut_wave_birth Other_10 — if(!is_execute) call_buff/passive + event_inherited", () => {
    const ast = [
      ifStmt(
        unary("!", v("is_execute")),
        block(
          call("scr_skill_call_buff", num(6009), v("owner")),
          call("scr_skill_call_passive", num(6377), v("owner")),
        ),
      ),
      call("event_inherited"),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_cut_wave_birth_Other_10").children,
    );
  });

  it("fencer_stance Alarm_2 — stage=1, event_inherited, if(!is_load) passive+event_user", () => {
    const ast = [
      assign(v("stage"), num(1)),
      call("event_inherited"),
      ifStmt(
        unary("!", v("is_load")),
        block(
          call("scr_skill_call_passive", num(6377), v("owner")),
          call("event_user", num(11)),
        ),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_b_fencer_stance_Alarm_2").children,
    );
  });

  it("sharpened_edge Other_15 — event_inherited + guarded scr_effect_update", () => {
    const ast = [
      call("event_inherited"),
      ifStmt(
        shortCircuit(
          "&&",
          v("is_open"),
          call("instance_exists", v("owner")),
          bin("!=", v("attack_result"), str("miss")),
        ),
        block(
          ifStmt(
            shortCircuit(
              "||",
              call("scr_is_weapon_type_any_hand", str("sword")),
              v("is_enemy_skill"),
            ),
            block(call("scr_effect_update", num(3944), v("owner"), num(5), num(5))),
          ),
        ),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_pass_skill_sharpened_edge_Other_15").children,
    );
  });

  it("safe_distance Other_16 — event_inherited + enemy count → ds_map_add", () => {
    const ast = [
      call("event_inherited"),
      call("__dsDebuggerMapClear", v("data")),
      assign(lv("_enemy_count"), call("scr_enemy_count_player", num(5)), true),
      ifStmt(
        lv("_enemy_count"),
        block(
          call(
            "ds_map_add",
            v("data"),
            str("Pyromantic_Power"),
            bin("*", num(5), lv("_enemy_count")),
          ),
          call(
            "ds_map_add",
            v("data"),
            str("Miracle_Chance"),
            bin("*", num(3), lv("_enemy_count")),
          ),
        ),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_pass_skill_safe_distance_Other_16").children,
    );
  });

  it("fencer_stance Other_15 — with(target) ds_map_replace × stage", () => {
    const entries = ["PRR", "CTA", "EVS"];
    const ast = [
      call("event_inherited"),
      withStmt(
        v("target"),
        ...entries.map((key) =>
          call(
            "ds_map_replace",
            otherVar("data"),
            str(key),
            bin("*", num(5), otherVar("stage")),
          ),
        ),
        call(
          "ds_map_replace",
          otherVar("data"),
          str("Bleeding_Chance"),
          bin("*", num(8), otherVar("stage")),
        ),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_b_fencer_stance_Other_15").children,
    );
  });
});

// ─── Medium handlers (10-25 nodes) ───────────────────────────

describe("medium handlers", () => {
  it("gloat Other_20 — debuff counting on-hit stat boost", () => {
    const ast = [
      ifStmt(
        v("is_open"),
        block(
          ifStmt(
            shortCircuit(
              "||",
              call("scr_is_weapon_type_any_hand", str("sword")),
              v("is_enemy_skill"),
            ),
            block(
              assign(lv("_crt"), num(1.5), true),
              assign(lv("_wdmg"), num(3), true),
              assign(lv("_manasteal"), num(3), true),
              assign(
                lv("_count"),
                call("scr_instance_in_list", num(5847), dot(v("target"), "buffs"), bool(false)),
                true,
              ),
              assign(
                lv("_bleed_count"),
                call("scr_instance_in_list", num(5988), dot(v("target"), "buffs"), bool(false)),
                true,
              ),
              compound("+", lv("_count"), lv("_bleed_count")),
              ifStmt(
                bin(">", lv("_count"), num(0)),
                block(
                  withStmt(
                    v("owner"),
                    compound("+", v("CRT"), bin("*", lv("_crt"), lv("_count"), true)),
                    compound("+", v("Weapon_Damage"), bin("*", lv("_wdmg"), lv("_count"), true)),
                    compound("+", v("Manasteal"), bin("*", lv("_manasteal"), lv("_count"), true)),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_pass_skill_gloat_Other_20").children,
    );
  });
});

// ─── Complex handlers (30-70 nodes) ──────────────────────────

describe("complex handlers", () => {
  it("care_blade Other_17 — weapon durability thresholds → stat bonuses", () => {
    // Helper: durability-check block for a given hand slot and stat suffixes
    const durabilityBlock = (slot: string, bleed: string, wdmg: string, crt: string) => [
      withStmt(
        gmlMacro(slot),
        withStmt(
          v("children"),
          ifStmt(
            bin("==", v("type"), str("sword")),
            block(
              assign(
                lv("_durability_ration"),
                bin("/", call("scr_inv_atr", str("Duration")), call("scr_inv_atr", str("MaxDuration"))),
              ),
            ),
          ),
        ),
      ),
      ifStmt(
        lv("_durability_ration"),
        block(
          ifStmt(bin(">", lv("_durability_ration"), num(0.8)), block(call("ds_map_add", v("data"), str(bleed), num(7)))),
          ifStmt(bin(">", lv("_durability_ration"), num(0.9)), block(call("ds_map_add", v("data"), str(wdmg), num(5)))),
          ifStmt(bin(">", lv("_durability_ration"), num(0.95)), block(call("ds_map_add", v("data"), str(crt), num(3)))),
        ),
      ),
    ];

    const ast = [
      assign(lv("lhand"), call("scr_is_weapon_type", str("sword")), true),
      assign(lv("rhand"), call("scr_is_right_hand_type", str("sword")), true),
      call("__dsDebuggerMapClear", v("data")),
      ifStmt(
        shortCircuit("||", lv("lhand"), lv("rhand")),
        block(
          assign(lv("_durability_ration"), num(0), true),
          ...durabilityBlock("o_inv_right_hand", "Bleeding_Chance_Main", "Weapon_Damage_Main", "CRT_Main"),
          assign(lv("_durability_ration"), num(0)),
          ...durabilityBlock("o_inv_left_hand", "Bleeding_Chance_Off", "Weapon_Damage_Off", "CRT_Off"),
        ),
      ),
      call("event_inherited"),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_pass_skill_care_blade_Other_17").children,
    );
  });

  it("baptism_of_fire Other_16 — fire/enemy counting around owner", () => {
    const ast = [
      call("event_inherited"),
      ifStmt(
        shortCircuit("&&", v("is_open"), call("instance_exists", v("owner"))),
        block(
          call("__dsDebuggerMapClear", v("data")),
          ifStmt(
            bin("==", v("save_counter"), num(0)),
            block(call("ds_map_add", v("data"), str("Fire_Resistance"), num(33))),
            block(postfix("--", v("save_counter"))),
          ),
          assign(lv("_fire_count"), num(0), true),
          assign(lv("_owner"), v("owner"), true),
          assign(lv("_vsn"), ow("VSN"), true),
          varDecl("_enemy_array"),
          ifStmt(
            v("is_enemy_skill"),
            block(
              assign(lv("_enemy_array"), call("scr_enemy_count_around", lv("_vsn"), bool(false), bool(false), bool(true), v("owner"))),
            ),
            block(
              assign(lv("_enemy_array"), call("scr_enemy_count_player", lv("_vsn"), bool(true))),
            ),
          ),
          assign(lv("_size"), call("array_length", lv("_enemy_array")), true),
          forLoop(
            assign(lv("i"), num(0), true),
            bin("<", lv("i"), lv("_size")),
            block(postfix("++", lv("i"))),
            withStmt(
              idx(lv("_enemy_array"), lv("i")),
              ifStmt(
                bin("<=", call("scr_tile_distance_min", lv("_owner"), v("id")), num(1)),
                block(postfix("++", lv("_fire_count"))),
              ),
            ),
          ),
          withStmt(
            gmlMacro("o_p_fire"),
            assign(lv("_distance"), call("scr_tile_distance", v("id"), lv("_owner")), true),
            ifStmt(
              bin("<=", lv("_distance"), lv("_vsn")),
              block(
                compound("+", lv("_fire_count"), bin("+", num(1), bin("<=", lv("_distance"), num(1), true), true)),
              ),
            ),
          ),
          ifStmt(
            bin(">", lv("_fire_count"), num(0)),
            block(
              call("ds_map_add", v("data"), str("Pyromantic_Power"), bin("*", num(2.5), lv("_fire_count"))),
            ),
          ),
        ),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_pass_skill_baptism_of_fire_Other_16").children,
    );
  });

  it("pyromania Other_16 — burning enemy count → scr_temp_incr_atr", () => {
    const ast = [
      call("event_inherited"),
      ifStmt(
        shortCircuit("&&", v("is_open"), call("instance_exists", v("owner"))),
        block(
          assign(lv("count"), num(0), true),
          varDecl("_enemy_array"),
          ifStmt(
            v("is_enemy_skill"),
            block(
              assign(lv("_enemy_array"), call("scr_enemy_count_around", dot(v("owner"), "VSN"), bool(false), bool(false), bool(true), v("owner"))),
            ),
            block(
              assign(lv("_enemy_array"), call("scr_enemy_count_player", dot(v("owner"), "VSN"), bool(true))),
            ),
          ),
          assign(lv("_size"), call("array_length", lv("_enemy_array")), true),
          forLoop(
            assign(lv("i"), num(0), true),
            bin("<", lv("i"), lv("_size")),
            block(postfix("++", lv("i"))),
            withStmt(
              idx(lv("_enemy_array"), lv("i")),
              ifStmt(
                shortCircuit(
                  "&&",
                  call("scr_instance_exists_in_list", num(5857)),
                  bin("<=", call("scr_tile_distance_min", otherVar("owner"), v("id")), dot(otherVar("owner"), "VSN")),
                ),
                block(postfix("++", lv("count"))),
              ),
            ),
          ),
          withStmt(
            v("owner"),
            ifStmt(
              bin(">", lv("count"), num(0)),
              block(
                call("scr_temp_incr_atr", str("MP_Restoration"), bin("*", num(20), lv("count")), num(1), v("id"), v("id")),
                call("scr_temp_incr_atr", str("Miscast_Chance"), bin("*", num(-10), lv("count")), num(1), v("id"), v("id")),
                call("scr_temp_incr_atr", str("Cooldown_Reduction"), bin("*", num(-10), lv("count")), num(1), v("id"), v("id")),
              ),
            ),
          ),
        ),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_pass_skill_pyromania_Other_16").children,
    );
  });

  it("stamina_training Other_13 — CD reduction + random skill selection", () => {
    const ast = [
      call("event_inherited"),
      ifStmt(
        call("instance_exists", v("owner")),
        block(
          ifStmt(
            shortCircuit(
              "&&",
              v("is_open"),
              { ...shortCircuit("||", v("is_enemy_skill"), call("scr_is_weapon_type_any_hand", str("sword"))), group: true } as any,
            ),
            block(
              call("scr_temp_effect_update", v("object_index"), v("owner"), str("MP_Restoration"), num(15), num(5), num(4)),
              assign(lv("_skill_array"), arrayInit(num(6167), num(6168), num(6169)), true),
              assign(lv("_array_length"), call("array_length", lv("_skill_array")), true),
              assign(lv("_skill_array"), call("array_shuffle", lv("_skill_array"))),
              assign(lv("_is_change_kd"), bool(false), true),
              forLoop(
                assign(lv("i"), num(0), true),
                bin("<", lv("i"), lv("_array_length")),
                block(postfix("++", lv("i"))),
                withStmt(
                  idx(lv("_skill_array"), lv("i")),
                  assign(lv("_kd"), call("scr_get_value_Dmap", v("skill"), str("KD")), true),
                  ifStmt(
                    bin(">", lv("_kd"), num(0)),
                    block(
                      call("scr_map_kd_decrease"),
                      withStmt(v("owner_skill"), call("scr_map_kd_decrease")),
                      assign(lv("_is_change_kd"), bool(true)),
                      breakStmt,
                    ),
                  ),
                ),
                ifStmt(lv("_is_change_kd"), block(breakStmt)),
              ),
            ),
          ),
        ),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_pass_skill_stamina_training_Other_13").children,
    );
  });

  it("cut_wave Other_10 — attack + dual wield offhand logic", () => {
    const ast = [
      // Guard: if(!instance_exists(owner)) exit
      ifStmt(unary("!", call("instance_exists", v("owner"))), block(exitStmt)),
      // category = "weapon"
      assign(v("category"), str("weapon")),
      // Main attack block: if target != aoe_zone
      ifStmt(
        bin("!=", dot(v("target"), "object_index"), gmlMacro("o_skill_aoe_zone")),
        block(
          assign(lv("_cta"), bin("*", num(0.75), dot(v("owner"), "PRC")), true),
          withStmt(
            v("owner"),
            call("scr_skill_attack", str("sword")),
            ifStmt(
              bin("!=", v("attack_result"), str("miss")),
              block(call("scr_temp_effect_update", otherVar("object_index"), v("id"), str("CTA"), lv("_cta"), num(5), num(3))),
            ),
            call("scr_atr_calc_combat"),
          ),
          ifStmt(
            call("instance_exists", v("target")),
            block(call("scr_skill_create_impact", dot(v("target"), "x"), dot(v("target"), "y"))),
          ),
          withStmt(v("target"), compound("+", v("diss"), num(100))),
        ),
      ),
      // Dual wield block: if is_middle && is_player(owner) && scr_two_hands_check()
      ifStmt(
        shortCircuit("&&", v("is_middle"), call("is_player", v("owner")), call("scr_two_hands_check")),
        block(
          ifStmt(
            shortCircuit(
              "&&",
              call("instance_exists", gmlMacro("o_pass_skill_dual_wielding_training")),
              scopedVar("is_open", "o_pass_skill_dual_wielding_training"),
            ),
            block(
              // Find offhand target
              ifStmt(
                shortCircuit(
                  "||",
                  unary("!", v("offhand_target")),
                  unary("!", call("instance_exists", v("offhand_target"))),
                  unary("!", call("object_is_ancestor", dot(v("offhand_target"), "object_index"), gmlMacro("o_enemy"))),
                ),
                block(
                  assign(v("offhand_target"), num(-4)),
                  forLoop(
                    assign(lv("i"), num(0), true),
                    bin("<", lv("i"), call("array_length", v("target_execute_array"))),
                    block(postfix("++", lv("i"))),
                    assign(lv("_target"), idx(v("target_execute_array"), lv("i")), true),
                    ifStmt(
                      shortCircuit(
                        "&&",
                        call("instance_exists", lv("_target")),
                        call("object_is_ancestor", dot(lv("_target"), "object_index"), gmlMacro("o_enemy")),
                      ),
                      block(assign(v("offhand_target"), lv("_target"))),
                    ),
                  ),
                ),
              ),
              // Execute offhand attack
              ifStmt(
                v("offhand_target"),
                block(
                  assign(lv("_slot"), num(4731), true),
                  ifStmt(
                    call("scr_is_right_hand_type", str("sword")),
                    block(
                      ifStmt(
                        unary("!", call("scr_is_weapon_type", str("sword"))),
                        block(assign(lv("_slot"), num(4729))),
                      ),
                    ),
                  ),
                  withStmt(
                    call("instance_create_depth", v("x"), v("y"), num(0), gmlMacro("o_offhand_atack_skill")),
                    assign(v("target"), otherVar("offhand_target")),
                    assign(idx(v("alarm"), num(0)), num(1)),
                    assign(v("owner"), otherVar("id")),
                    assign(v("slot"), lv("_slot")),
                    assign(v("destroy_after_hit"), bool(true)),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_cut_wave_Other_10").children,
    );
  });

  it("advance Alarm_0 — recursive alarm movement + melee attack", () => {
    const ast = [
      ifStmt(
        shortCircuit("&&", call("instance_exists", v("owner")), call("instance_exists", v("target"))),
        block(
          assign(v("turn_count"), call("scr_tile_distance_min", v("owner"), v("target"))),
          assign(v("xx"), call("scr_round_cell", dot(v("owner"), "x"))),
          assign(v("yy"), call("scr_round_cell", dot(v("owner"), "y"))),
          ifStmt(
            shortCircuit("&&", bin(">", v("turn_count"), num(1)), call("ds_list_empty", dot(v("owner"), "lock_turn"))),
            block(
              withStmt(
                v("owner"),
                call("scr_movementDust"),
                ifStmt(
                  unary("!", call("scr_one_path_move", otherVar("target"), bool(true), v("id"))),
                  block(call("instance_destroy", otherVar("id"))),
                ),
              ),
              assign(idx(v("alarm"), num(0)), num(2)),
            ),
            // else: arrived at target — attack
            block(
              call("scr_skill_call_passive", num(6377), v("owner")),
              call("scr_skill_call_buff", num(6009), v("owner")),
              ifStmt(
                bin("==", v("turn_count"), num(1)),
                block(
                  assign(lv("_bleed_res"), bin("*", num(1.5), dot(v("owner"), "AGL")), true),
                  assign(lv("_damage_rec"), dot(v("owner"), "PRC"), true),
                  assign(lv("_target"), v("target"), true),
                  assign(lv("_object_index"), v("object_index"), true),
                  withStmt(
                    v("owner"),
                    assign(lv("hit"), call("scr_skill_attack", str("sword")), true),
                    call("scr_hit_deformation", otherVar("target"), num(5618)),
                    ifStmt(
                      shortCircuit("&&", lv("hit"), v("is_deal_damage")),
                      block(
                        call("scr_temp_effect_update", lv("_object_index"), lv("_target"), str("Bleeding_Resistance"), unary("-", lv("_bleed_res")), num(5), num(1)),
                        call("scr_temp_effect_update", lv("_object_index"), lv("_target"), str("Damage_Received"), unary("-", lv("_damage_rec")), num(5), num(1)),
                      ),
                    ),
                  ),
                ),
              ),
              ifStmt(
                call("is_player", v("owner")),
                block(
                  withStmt(gmlMacro("o_player"), call("event_user", num(5))),
                  withStmt(gmlMacro("o_fogrender"), call("event_user", num(2))),
                ),
              ),
              call("event_inherited"),
            ),
          ),
        ),
        block(call("event_inherited")),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_advance_Alarm_0").children,
    );
  });
});

// ─── Domain semantic macro tests ─────────────────────────────

describe("domain semantic macros", () => {
  it("advance_Alarm_0 — rebuilt with semantic macros", () => {
    const ast = [
      guardBothExist(
        ...distanceCheck(),
        ifStmt(
          shortCircuit(
            "&&",
            bin(">", v("turn_count"), num(1)),
            call("ds_list_empty", dot(v("owner"), "lock_turn")),
          ),
          block(...chargeMove()),
          block(
            call("scr_skill_call_passive", num(6377), v("owner")),
            call("scr_skill_call_buff", num(6009), v("owner")),
            ifStmt(
              bin("==", v("turn_count"), num(1)),
              block(
                ...meleeAttackBlock({
                  weaponType: "sword",
                  deformationSprite: 5618,
                  debuffs: [
                    {
                      localName: "_bleed_res",
                      stat: "Bleeding_Resistance",
                      formula: bin("*", num(1.5), dot(v("owner"), "AGL")),
                      duration: 5,
                      stacks: 1,
                    },
                    {
                      localName: "_damage_rec",
                      stat: "Damage_Received",
                      formula: dot(v("owner"), "PRC"),
                      duration: 5,
                      stacks: 1,
                    },
                  ],
                }),
              ),
            ),
            playerUIRefresh(),
            call("event_inherited"),
          ),
        ),
      ),
    ];
    expect(ast).toEqual(
      loadAst("gml_Object_o_advance_Alarm_0").children,
    );
  });
});

describe("chargeHandler + new domain macros", () => {
  it("advance_Alarm_0 — rebuilt with chargeHandler + independent primitives", () => {
    // Local var declarations for debuff formulas
    const bleedResLocal = assign(
      lv("_bleed_res"),
      bin("*", num(1.5), dot(v("owner"), "AGL")),
      true,
    );
    const dmgRecvLocal = assign(
      lv("_damage_rec"),
      dot(v("owner"), "PRC"),
      true,
    );

    // Scope bridging: capture target and object_index before entering with(owner)
    const scopeBridge = [
      assign(lv("_target"), v("target"), true),
      assign(lv("_object_index"), v("object_index"), true),
    ];

    // Build the arrival body using independent primitives
    const arrivalBody = [
      ...triggerPassive(num(6377)),
      ...triggerBuff(num(6009)),
      ifStmt(
        bin("==", v("turn_count"), num(1)),
        block(
          bleedResLocal,
          dmgRecvLocal,
          ...scopeBridge,
          withStmt(
            v("owner"),
            ...skillAttack(str("sword")),
            ...hitVfx(num(5618)),
            ifStmt(
              shortCircuit("&&", lv("hit"), v("is_deal_damage")),
              block(
                ...tempEffect({ stat: str("Bleeding_Resistance"), localVar: lv("_bleed_res"), duration: num(5), stacks: num(1) }),
                ...tempEffect({ stat: str("Damage_Received"), localVar: lv("_damage_rec"), duration: num(5), stacks: num(1) }),
              ),
            ),
          ),
        ),
      ),
    ];
    const ast = chargeHandler(arrivalBody);
    expect(ast).toEqual(
      loadAst("gml_Object_o_advance_Alarm_0").children,
    );
  });
});

describe("assembleEvent — hook boilerplate + canvas body", () => {
  it("cut_wave Other_10 — canvas body + shell:onHit boilerplate", () => {
    // ── Canvas body: what the modder writes ──
    // This is all the modder sees in the block editor.

    // Local var: CTA formula
    const ctaLocal = assign(
      lv("_cta"),
      bin("*", num(0.75), dot(v("owner"), "PRC")),
      true,
    );

    // Attack + conditional self-buff
    const attackBody = projectileAttack(str("sword"), [
      ifStmt(
        bin("!=", v("attack_result"), str("miss")),
        block(
          ...tempEffectSelf({ stat: str("CTA"), value: lv("_cta"), duration: num(5), stacks: num(3) }),
        ),
      ),
    ]);

    // Post-attack visuals
    const postAttack = [
      ...combatImpact(),
      ...hitDisplacement(num(100)),
    ];

    const canvasBody = [ctaLocal, ...attackBody, ...postAttack];

    // ── assembleEvent wraps with boilerplate ──
    // guard(!exists(owner)) → category="weapon" → if(target!=aoe_zone){body} → offhand
    const ast = assembleEvent(
      {
        kind: "shell",
        hook: "onHit",
        meta: { isWeaponAttack: true, isAoe: true, offhand: true },
        weaponType: str("sword"),
      },
      canvasBody,
    );

    expect(ast).toEqual(
      loadAst("gml_Object_o_cut_wave_Other_10").children,
    );
  });
});
