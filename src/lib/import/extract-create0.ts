/**
 * Extract EntityMeta from Create_0 AST (skill + ico).
 *
 * Pattern-matches the canonical assignment sequences produced by
 * skillCreate / icoCreate / passiveCreate macros and extracts
 * the form field values into a Partial<EntityMeta>.
 *
 * Numeric resource references (main_spell, target_group, click_snd)
 * are resolved to symbolic names using ResolveMaps.
 */

import type { EntityMeta } from "../schema/entity";
import type { ResolveMaps } from "./resolve";

// ═══════════════════════════════════════════════════════════════
// Types — minimal AST node shapes for pattern matching
// ═══════════════════════════════════════════════════════════════

interface AstNode {
  readonly t: string;
  readonly [key: string]: unknown;
}

// ═══════════════════════════════════════════════════════════════
// Skill Create_0 extractor
// ═══════════════════════════════════════════════════════════════

/**
 * Extract EntityMeta from a skill object's Create_0 AST.
 *
 * Expected pattern:
 *   event_inherited();
 *   startcast_sprite_tag = "s_xxx";
 *   skill = "Name";
 *   info = ds_list_find_value(global.skill_info_text, 3);
 *   main_spell = NNNN;
 *   ds_list_add(attribute, ds_map_find_value(global.attribute, "STR"), ...);
 *   scr_skill_atr(NN);
 *   [optional: filter = scr_xxx; delete_on_line = true; target_group = N;]
 *   click_snd = NNNN;
 */
export function extractSkillCreate(
  block: AstNode,
  maps: ResolveMaps,
): Partial<EntityMeta> {
  const children = (block as any).children as AstNode[];
  if (!Array.isArray(children)) return {};

  const meta: Record<string, unknown> = {};

  for (const stmt of children) {
    // Simple assignments: var = expr
    if (stmt.t === "assign") {
      const lhs = stmt.lhs as AstNode;
      const rhs = stmt.rhs as AstNode;
      if (lhs?.t !== "var") continue;
      const name = lhs.name as string;

      switch (name) {
        case "startcast_sprite_tag":
          if (rhs.t === "str") meta.spriteTag = rhs.value as string;
          break;
        case "skill":
          if (rhs.t === "str") meta.skillName = rhs.value as string;
          break;
        case "main_spell":
          if (rhs.t === "num") {
            const resolved = maps.objects.get(rhs.value as number);
            meta.mainSpell = resolved ?? String(rhs.value);
          }
          break;
        case "filter":
          if (rhs.t === "fn_ref") meta.filter = rhs.name as string;
          else if (rhs.t === "var") meta.filter = rhs.name as string;
          break;
        case "delete_on_line":
          if (rhs.t === "bool") meta.deleteOnLine = rhs.value as boolean;
          break;
        case "target_group":
          if (rhs.t === "num") {
            const resolved = maps.objects.get(rhs.value as number);
            meta.targetGroup = resolved ?? String(rhs.value);
          }
          break;
        case "click_snd":
          if (rhs.t === "num") {
            const resolved = maps.sounds.get(rhs.value as number);
            meta.clickSnd = resolved ?? String(rhs.value);
          }
          break;
      }
    }

    // ds_list_add(attribute, ds_map_find_value(global.attribute, "STR"), ...)
    if (stmt.t === "call" && (stmt as any).fn === "ds_list_add") {
      const args = (stmt as any).args as AstNode[];
      if (args?.[0]?.t === "var" && (args[0] as any).name === "attribute") {
        const attrs: string[] = [];
        for (let i = 1; i < args.length; i++) {
          const arg = args[i];
          if (arg.t === "call" && (arg as any).fn === "ds_map_find_value") {
            const innerArgs = (arg as any).args as AstNode[];
            if (innerArgs?.[1]?.t === "str") {
              attrs.push(innerArgs[1].value as string);
            }
          }
        }
        if (attrs.length > 0) meta.attributes = attrs;
      }
    }

    // scr_skill_atr(NN) — legacy support for import from datamine
    // New entities use inline assignments; no extraction needed for new format
    if (stmt.t === "call" && (stmt as any).fn === "scr_skill_atr") {
      const args = (stmt as any).args as AstNode[];
      if (args?.[0]?.t === "num") {
        // Legacy: store as number for backward compat during import
        (meta as any).legacySkillAtr = args[0].value as number;
      }
    }
  }

  return meta as Partial<EntityMeta>;
}

// ═══════════════════════════════════════════════════════════════
// Ico Create_0 extractor
// ═══════════════════════════════════════════════════════════════

/**
 * Extract unlock fields from an ico object's Create_0 AST.
 *
 * Expected pattern:
 *   event_inherited();
 *   child_skill = NNNN;
 *   event_perform_object(child_skill, ev_create, 0);
 *   [optional: attributes_names_to_open = ["STR", "AGL"];]
 *   [optional: attributes_value_to_open = N;]
 *   [optional: level_to_open = N;]
 *   [optional: tier_to_open = global.xxx;]
 */
export function extractIcoCreate(
  block: AstNode,
  _maps: ResolveMaps,
): Partial<EntityMeta> {
  const children = (block as any).children as AstNode[];
  if (!Array.isArray(children)) return {};

  const meta: Record<string, unknown> = {};

  for (const stmt of children) {
    if (stmt.t !== "assign") continue;

    const lhs = stmt.lhs as AstNode;
    const rhs = stmt.rhs as AstNode;
    if (lhs?.t !== "var") continue;
    const name = lhs.name as string;

    switch (name) {
      case "attributes_names_to_open":
        if (rhs.t === "array_init") {
          const elems = (rhs as any).elements as AstNode[];
          meta.unlockAttrs = elems
            ?.filter((e) => e.t === "str")
            .map((e) => e.value as string);
        }
        break;
      case "attributes_value_to_open":
        if (rhs.t === "num") meta.unlockAttrValue = rhs.value as number;
        break;
      case "level_to_open":
        if (rhs.t === "num") meta.unlockLevel = rhs.value as number;
        break;
      case "tier_to_open":
        if (rhs.t === "var" && (rhs as any).scope === "global") {
          meta.unlockTier = `global.${rhs.name}`;
        }
        break;
    }
  }

  return meta as Partial<EntityMeta>;
}

// ═══════════════════════════════════════════════════════════════
// Passive Create_0 extractor
// ═══════════════════════════════════════════════════════════════

/**
 * Extract form fields from a passive skill's Create_0 AST.
 *
 * Expected pattern:
 *   event_inherited();
 *   info = ds_list_find_value(global.skill_info_text, 3);
 *   scr_skill_atr("key");
 *   [optional: attributes_names_to_open = [...]; attributes_value_to_open = N;]
 *   [optional: level_to_open = N; tier_to_open = global.xxx;]
 *   weapon = "sword";
 *   [optional: add_turn = 0;]
 */
export function extractPassiveCreate(
  block: AstNode,
  _maps: ResolveMaps,
): Partial<EntityMeta> {
  const children = (block as any).children as AstNode[];
  if (!Array.isArray(children)) return {};

  const meta: Record<string, unknown> = {};

  for (const stmt of children) {
    if (stmt.t === "assign") {
      const lhs = stmt.lhs as AstNode;
      const rhs = stmt.rhs as AstNode;
      if (lhs?.t !== "var") continue;
      const name = lhs.name as string;

      switch (name) {
        case "weapon":
          if (rhs.t === "str") meta.weapon = rhs.value as string;
          break;
        case "add_turn":
          if (rhs.t === "num") meta.addTurn = rhs.value as number;
          break;
        case "attributes_names_to_open":
          if (rhs.t === "array_init") {
            const elems = (rhs as any).elements as AstNode[];
            meta.unlockAttrs = elems
              ?.filter((e) => e.t === "str")
              .map((e) => e.value as string);
          }
          break;
        case "attributes_value_to_open":
          if (rhs.t === "num") meta.unlockAttrValue = rhs.value as number;
          break;
        case "level_to_open":
          if (rhs.t === "num") meta.unlockLevel = rhs.value as number;
          break;
        case "tier_to_open":
          if (rhs.t === "var" && (rhs as any).scope === "global") {
            meta.unlockTier = `global.${rhs.name}`;
          }
          break;
      }
    }

    // scr_skill_atr("key") or scr_skill_atr(NN)
    if (stmt.t === "call" && (stmt as any).fn === "scr_skill_atr") {
      const args = (stmt as any).args as AstNode[];
      if (args?.[0]?.t === "str") {
        meta.skillAtr = args[0].value as string;
      } else if (args?.[0]?.t === "num") {
        meta.skillAtr = args[0].value as number;
      }
    }
  }

  return meta as Partial<EntityMeta>;
}
