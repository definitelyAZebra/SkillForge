/**
 * Hook Boilerplate — generates per-(kind, hook) prefix/suffix AST.
 *
 * This is the "invisible framework" layer: boilerplate that modders never
 * see or edit, automatically wrapped around their canvas body at codegen time.
 *
 * Driven by:
 *   - Entity kind + hook name (from hook registry)
 *   - EntityMeta (isWeaponAttack, offhand, isAoe)
 *   - SkillConfig (weaponType)
 */

import type { EntityKindValue, EntityMeta } from "../schema/entity";
import type { GmlStmt, GmlExpr } from "./gml-ast";
import {
  ifStmt,
  block,
  assign,
  call,
  v,
  str,
  num,
  bin,
  unary,
  dot,
  exitStmt,
  withStmt,
  shortCircuit,
  gmlMacro,
  lv,
  scopedVar,
  forLoop,
  postfix,
  idx,
  otherVar,
  bool,
} from "../macros/index";

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

export interface HookBoilerplate {
  /** Statements injected before the canvas body. */
  readonly prefix: readonly GmlStmt[];
  /** Statements injected after the canvas body. */
  readonly suffix: readonly GmlStmt[];
  /**
   * If set, the canvas body is wrapped in this function.
   * E.g. AoE zone skip: body → if(target.object_index != o_skill_aoe_zone) { body }
   */
  readonly wrapBody?: (body: GmlStmt[]) => GmlStmt[];
}

export interface BoilerplateContext {
  readonly kind: EntityKindValue;
  readonly hook: string;
  readonly meta?: EntityMeta;
  readonly weaponType?: GmlExpr;
}

// ═══════════════════════════════════════════════════════════════
// Boilerplate fragments
// ═══════════════════════════════════════════════════════════════

/** if (!instance_exists(owner)) exit; */
function guardOwnerExists(): GmlStmt {
  return ifStmt(unary("!", call("instance_exists", v("owner"))), block(exitStmt));
}

/** if (!instance_exists(owner) || !instance_exists(target)) { event_inherited(); exit; } */
function guardBothExistWrapper(): GmlStmt {
  return ifStmt(
    shortCircuit(
      "||",
      unary("!", call("instance_exists", v("owner"))),
      unary("!", call("instance_exists", v("target"))),
    ),
    block(call("event_inherited"), exitStmt),
  );
}

/** category = "weapon" */
function categoryWeapon(): GmlStmt {
  return assign(v("category"), str("weapon"));
}

/**
 * Offhand dual-wield block.
 * Full dual-wield offhand attack logic (~80 lines).
 */
function offhandBlock(weaponType: GmlExpr): GmlStmt {
  return ifStmt(
    shortCircuit(
      "&&",
      v("is_middle"),
      call("is_player", v("owner")),
      call("scr_two_hands_check"),
    ),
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
                call("scr_is_right_hand_type", weaponType),
                block(
                  ifStmt(
                    unary("!", call("scr_is_weapon_type", weaponType)),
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
  );
}

/** Player UI refresh (event_user(5) + fogrender event_user(2)). */
function playerUIRefresh(): GmlStmt {
  return ifStmt(
    call("is_player", v("owner")),
    block(
      call("event_user", num(5)),
      withStmt(gmlMacro("o_fogrender"), call("event_user", num(2))),
    ),
  );
}

// ═══════════════════════════════════════════════════════════════
// Main dispatch
// ═══════════════════════════════════════════════════════════════

/**
 * Generate hook-level boilerplate for a given (kind, hook, meta) triple.
 *
 * The canvas body goes between prefix and suffix.
 * E.g. for (shell, onHit):
 *   prefix: guard + category + if(target != aoe_zone) {
 *   suffix: } + offhand
 */
export function generateHookBoilerplate(ctx: BoilerplateContext): HookBoilerplate {
  const key = `${ctx.kind}:${ctx.hook}`;

  switch (key) {
    case "shell:onHit":
    case "aoe:onHit":
      return shellOnHitBoilerplate(ctx);
    case "target:onHit":
      return targetOnHitBoilerplate(ctx);
    default:
      return { prefix: [], suffix: [] };
  }
}

/**
 * Shell/AoE onHit boilerplate (Other_10).
 *
 * Prefix:
 *   1. if(!instance_exists(owner)) exit
 *   2. category = "weapon" (if isWeaponAttack)
 *   3. if(target.object_index != o_skill_aoe_zone) { ... } (if isAoe)
 *
 * Suffix:
 *   4. offhandBlock (if offhand && isAoe)
 */
function shellOnHitBoilerplate(ctx: BoilerplateContext): HookBoilerplate {
  const meta = ctx.meta ?? {};
  const prefix: GmlStmt[] = [];
  const suffix: GmlStmt[] = [];
  let wrapBody: ((body: GmlStmt[]) => GmlStmt[]) | undefined;

  // 1. Guard
  prefix.push(guardOwnerExists());

  // 2. Category
  if (meta.isWeaponAttack !== false) {
    prefix.push(categoryWeapon());
  }

  // 3. AoE zone skip — wraps canvas body
  if (meta.isAoe !== false) {
    wrapBody = (body) => [
      ifStmt(
        bin("!=", dot(v("target"), "object_index"), gmlMacro("o_skill_aoe_zone")),
        block(...body),
      ),
    ];
  }

  // 4. Offhand (explicit opt-in)
  if (meta.offhand) {
    const wt = ctx.weaponType ?? str(meta.weaponType ?? "sword");
    suffix.push(offhandBlock(wt));
  }

  return { prefix, suffix, wrapBody };
}

/**
 * Target onHit boilerplate (Alarm_0 for charge-type skills).
 *
 * Prefix:
 *   1. guardBothExist wrapper (instance_exists(owner) && instance_exists(target))
 *
 * Suffix:
 *   2. Player UI refresh (event_user(5) + fogrender)
 *   3. event_inherited()
 */
function targetOnHitBoilerplate(ctx: BoilerplateContext): HookBoilerplate {
  const meta = ctx.meta ?? {};
  const suffix: GmlStmt[] = [];

  // Offhand (explicit opt-in)
  if (meta.offhand) {
    const wt = ctx.weaponType ?? str(meta.weaponType ?? "sword");
    suffix.push(offhandBlock(wt));
  }

  suffix.push(playerUIRefresh(), call("event_inherited"));

  return {
    prefix: [guardBothExistWrapper()],
    suffix,
  };
}
