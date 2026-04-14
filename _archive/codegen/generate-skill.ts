/**
 * GML codegen for complete skill object chain.
 *
 * Generates for active skills:
 *   - o_skill_XXX Create_0        (skill runtime)
 *   - o_skill_XXX_ico Create_0    (skill tree icon)
 *   - o_skill_XXX Other_17        (stat formulas)
 *   - o_skill_XXX Other_13        (cast execution stub)
 *   - o_XXX Create_0              (spell instance)
 *   - o_XXX_birth Create_0        (spellbirth)
 *   - o_XXX Other_10              (spell effect)
 *   - o_XXX Destroy_0             (cleanup)
 *
 * Generates for passive skills:
 *   - o_pass_skill_XXX Create_0   (passive object + unlock)
 *   - o_pass_skill_XXX Other_17   (stat formulas or custom recalc)
 *   - o_pass_skill_XXX Other_13   (on-cast hook, optional)
 *   - o_pass_skill_XXX Other_19   (on-kill hook, optional)
 *   - o_pass_skill_XXX Other_20   (pre-attack hook, optional)
 */

import type { SkillFile, ActiveSkill, PassiveSkill, StatFormula, SpellConfig, EffectBlock, BehaviorBlock, SpellParent, UnlockConditions } from "../schema";
import { exprToGml } from "./expr-to-gml";

export interface GeneratedEvent {
  filename: string;
  code: string;
}

/**
 * Generate all GML event files for a skill.
 * Returns array of { filename, code } pairs.
 */
export function generateSkill(file: SkillFile, treeName?: string): GeneratedEvent[] {
  const { meta, skill } = file.data;
  if (skill.type !== "active") {
    return generatePassiveSkill(meta.name, meta.displayName, skill, treeName);
  }

  const name = meta.name;
  const displayName = meta.displayName;

  const results: GeneratedEvent[] = [
    {
      filename: `gml_Object_o_skill_${name}_Create_0.gml`,
      code: genSkillCreate(name, displayName, skill),
    },
    {
      filename: `gml_Object_o_skill_${name}_ico_Create_0.gml`,
      code: genIcoCreate(name, skill.unlock, treeName),
    },
    {
      filename: `gml_Object_o_skill_${name}_Other_17.gml`,
      code: genOther17(skill.formulas),
    },
    {
      filename: `gml_Object_o_skill_${name}_Other_13.gml`,
      code: genOther13(),
    },
  ];

  // Spell object chain (only if effects defined)
  if (skill.spell.effects.length > 0) {
    results.push(
      {
        filename: `gml_Object_o_${name}_Create_0.gml`,
        code: genSpellCreate(skill.spell),
      },
      {
        filename: `gml_Object_o_${name}_birth_Create_0.gml`,
        code: genBirthCreate(name),
      },
      {
        filename: `gml_Object_o_${name}_Other_10.gml`,
        code: genSpellOther10(skill.spell.effects),
      },
      {
        filename: `gml_Object_o_${name}_Destroy_0.gml`,
        code: genSpellDestroy(),
      },
    );
  }

  return results;
}

// ── Event generators ────────────────────────────────────────

function genSkillCreate(name: string, displayName: string, skill: ActiveSkill): string {
  const csv = skill.csv;
  const attrs = inferAttributes(skill.formulas);

  const lines: string[] = [];
  lines.push("event_inherited();");

  lines.push(`startcast_sprite_tag = "${csv.startcast}";`);
  lines.push(`skill = "${displayName}";`);

  // main_spell — reference spell object by name (UTMT compiler resolves to asset index)
  lines.push(`main_spell = o_${name};`);

  // attributes
  if (attrs.length > 0) {
    const attrEntries = attrs
      .map((a) => `ds_map_find_value(global.attribute, "${a}")`)
      .join(", ");
    lines.push(`ds_list_add(attribute, ${attrEntries});`);
  }

  // scr_skill_atr — arg is unused for active skills but argument[0] is read unconditionally
  lines.push("scr_skill_atr(0);");

  return lines.join("\n");
}

function genIcoCreate(name: string, unlock: UnlockConditions, treeName?: string): string {
  const lines: string[] = [];
  lines.push("event_inherited();");
  lines.push(`child_skill = o_skill_${name};`);
  lines.push("event_perform_object(child_skill, ev_create, 0);");

  const attrKeys = Object.keys(unlock.attributeRequirements);
  if (attrKeys.length > 0) {
    const namesArr = attrKeys.map((k) => `"${k}"`).join(", ");
    lines.push(`attributes_names_to_open = [${namesArr}];`);
    // GML uses a single threshold value for all attributes
    const maxVal = Math.max(...Object.values(unlock.attributeRequirements));
    lines.push(`attributes_value_to_open = ${maxVal};`);
  }
  if (unlock.levelRequired > 0) {
    lines.push(`level_to_open = ${unlock.levelRequired};`);
  }
  // tier_to_open references the PREVIOUS tier's global array.
  // Tier N skill needs tier N-1 to be fully learned before unlocking.
  if (unlock.tier > 1) {
    const prevTier = unlock.tier - 1;
    if (treeName) {
      lines.push(`tier_to_open = global.${treeName}_tier${prevTier};`);
    } else {
      lines.push(`tier_to_open = /* global.<tree>_tier${prevTier} */;`);
    }
  }

  return lines.join("\n");
}

function genOther17(formulas: StatFormula[]): string {
  if (formulas.length === 0) {
    return "event_inherited();";
  }

  const lines: string[] = [];
  lines.push("if (instance_exists(owner))");
  lines.push("{");
  for (const f of formulas) {
    lines.push(`    ds_map_replace(data, "${f.stat}", ${exprToGml(f.expr)});`);
  }
  lines.push("}");
  lines.push("event_inherited();");
  return lines.join("\n");
}

function genOther13(): string {
  return "event_inherited();";
}

// ── Spell generators ────────────────────────────────────────

function genSpellCreate(spell: SpellConfig): string {
  const parent = spell.parent;

  if (parent === "o_shell" || parent === "o_shell_damage") {
    return genShellCreate(spell);
  }
  if (parent === "o_aoe_spell_multiturn") {
    return genMultiturnCreate(spell);
  }
  // o_aoe_spell or o_aoe_spell_animated
  return genAoeCreate(spell);
}

function genAoeCreate(spell: SpellConfig): string {
  const lines: string[] = [];
  lines.push("event_inherited();");
  lines.push("scr_damage_init();");
  lines.push("scr_light_off();");
  lines.push("scr_set_lt();");
  lines.push("is_execute = false;");

  if (spell.castFrame != null) {
    lines.push(`cast_frame = ${spell.castFrame};`);
  }
  lines.push(`speed = ${spell.speed ?? 0};`);
  lines.push("image_speed = 1;");
  lines.push("image_xscale = 0;");

  if (spell.destroyOnCastFrame != null) {
    lines.push(`destroy_on_cast_frame = ${spell.destroyOnCastFrame};`);
  }

  lines.push("alarm[10] = 1;");

  if (spell.sound != null) {
    lines.push(`scr_audio_play_at(${spell.sound});`);
  }

  return lines.join("\n");
}

function genShellCreate(spell: SpellConfig): string {
  const lines: string[] = [];
  lines.push("event_inherited();");
  lines.push("scr_damage_init();");
  lines.push("is_missile = true;");
  lines.push(`speed = ${spell.speed ?? 10};`);

  if (spell.canReflect !== false) {
    lines.push("can_reflect = true;");
  }

  if (spell.sound != null) {
    lines.push(`scr_audio_play_at(${spell.sound});`);
  }

  return lines.join("\n");
}

function genMultiturnCreate(spell: SpellConfig): string {
  const lines: string[] = [];
  lines.push("event_inherited();");
  lines.push("scr_damage_init();");

  if (spell.skillDuration != null) {
    lines.push(`skill_duration = ${spell.skillDuration};`);
  }

  if (spell.sound != null) {
    lines.push(`scr_audio_play_at(${spell.sound});`);
  }

  return lines.join("\n");
}

function genBirthCreate(name: string): string {
  const lines: string[] = [];
  lines.push("event_inherited();");
  lines.push("scr_light_off();");
  lines.push("is_flying = true;");
  lines.push(`spell = o_${name};`);
  return lines.join("\n");
}

function genSpellOther10(effects: EffectBlock[]): string {
  const lines: string[] = [];

  // Standard guard
  lines.push("if (!instance_exists(owner))");
  lines.push("{");
  lines.push("    exit;");
  lines.push("}");

  const weaponEffects = effects.filter((e) => e.kind === "weapon_attack");
  const otherEffects = effects.filter((e) => e.kind !== "weapon_attack");

  if (weaponEffects.length > 0) {
    lines.push("var hit = 0;");
    lines.push("if (target.object_index != o_skill_aoe_zone)");
    lines.push("{");

    for (const effect of weaponEffects) {
      genWeaponAttack(effect as Extract<EffectBlock, { kind: "weapon_attack" }>, lines);
    }

    // Non-weapon effects inside the AoE guard (after weapon hit)
    for (const effect of otherEffects) {
      genEffect(effect, lines, "    ");
    }

    lines.push("}");
  } else {
    for (const effect of otherEffects) {
      genEffect(effect, lines, "");
    }
  }

  return lines.join("\n");
}

function genWeaponAttack(
  effect: Extract<EffectBlock, { kind: "weapon_attack" }>,
  lines: string[],
): void {
  lines.push("    with (owner)");
  lines.push("    {");
  lines.push(`        hit = scr_skill_attack("${effect.weaponType}");`);

  if (effect.hitAnimation != null) {
    lines.push("        if (hit)");
    lines.push("        {");
    lines.push("            with (other.target)");
    lines.push("            {");
    lines.push(`                with (scr_guiAnimation(${effect.hitAnimation}, 1, 1, 0))`);
    lines.push("                {");
    lines.push("                    scr_set_lt();");
    lines.push("                }");
    lines.push("            }");
    lines.push("        }");
  }

  lines.push("    }");

  if (effect.createImpact) {
    lines.push("    if (hit)");
    lines.push("    {");
    lines.push("        scr_skill_create_impact(target.x, target.y);");
    lines.push("    }");
  }
}

/** Emit GML lines for one BehaviorBlock (shared kinds). Buff-specific kinds are no-ops. */
export function genEffect(effect: BehaviorBlock, lines: string[], indent = ""): void {
  switch (effect.kind) {
    case "magic_damage":
      for (const [type, expr] of Object.entries(effect.damages)) {
        if (expr) lines.push(`${indent}${type}_Damage = ${exprToGml(expr)};`);
      }
      lines.push(`${indent}scr_skill_damage();`);
      break;
    case "apply_buff": {
      const tgt = effect.target === "owner" ? "owner" : "target";
      lines.push(
        `${indent}scr_effect_create(${effect.buffRef}, ${exprToGml(effect.duration)}, ${tgt}, owner${effect.stage ? `, ${exprToGml(effect.stage)}` : ""});`,
      );
      break;
    }
    case "chance_effect": {
      const tgt = effect.target === "owner" ? "owner" : "target";
      if (effect.resistance) {
        lines.push(`${indent}var _chance = ${exprToGml(effect.chance)};`);
        lines.push(`${indent}if (scr_chance_value(_chance - ${tgt}.${effect.resistance}))`);
      } else {
        lines.push(`${indent}if (scr_chance_value(${exprToGml(effect.chance)}))`);
      }
      lines.push(`${indent}{`);
      lines.push(`${indent}    scr_effect_create(${effect.effect}, ${exprToGml(effect.duration)}, ${tgt}, owner);`);
      lines.push(`${indent}}`);
      break;
    }
    case "knockback":
      if (effect.distance) {
        lines.push(`${indent}scr_cast_knockback(owner, target, ${exprToGml(effect.distance)});`);
      } else {
        lines.push(`${indent}scr_cast_knockback(owner, target);`);
      }
      break;
    case "bleed_check": {
      const lo = effect.minSeverity ?? 2;
      const hi = effect.maxSeverity ?? 6;
      lines.push(`${indent}var _bleed_chance = ${exprToGml(effect.chance)};`);
      lines.push(`${indent}with (target)`);
      lines.push(`${indent}{`);
      lines.push(`${indent}    if (object_is_ancestor(object_index, o_unit))`);
      lines.push(`${indent}    {`);
      lines.push(`${indent}        var _resistance = scr_get_body_resistance(id, Body_Part);`);
      lines.push(`${indent}        if (scr_chance_value(_bleed_chance - _resistance))`);
      lines.push(`${indent}        {`);
      lines.push(`${indent}            scr_bleedChange(id, Body_Part, irandom_range(${lo}, ${hi}), _resistance);`);
      lines.push(`${indent}        }`);
      lines.push(`${indent}    }`);
      lines.push(`${indent}}`);
      break;
    }
    case "custom":
      for (const line of effect.gml.split("\n")) {
        lines.push(`${indent}${line}`);
      }
      break;
    case "temp_stat_mod": {
      const tgt = effect.target === "owner" ? "owner" : "target";
      const parts = [`"${effect.stat}"`, exprToGml(effect.value), exprToGml(effect.duration), tgt, tgt];
      if (effect.hidden) parts.push("true");
      lines.push(`${indent}scr_temp_incr_atr(${parts.join(", ")});`);
      break;
    }
    case "self_damage":
      lines.push(`${indent}scr_pure_damage(_id, id, ${exprToGml(effect.amount)});`);
      break;
    case "mp_drain": {
      const drainTgt = effect.target === "target" ? "target" : "owner";
      lines.push(`${indent}scr_restore_mp(${drainTgt}, ${exprToGml(effect.amount)});`);
      break;
    }
    default:
      break;
  }
}

function genSpellDestroy(): string {
  const lines: string[] = [];
  lines.push("if (is_player(owner))");
  lines.push("{");
  lines.push("    scr_allturn();");
  lines.push("}");
  return lines.join("\n");
}

// ── Passive skill generators ────────────────────────────────

function generatePassiveSkill(name: string, displayName: string, skill: PassiveSkill, treeName?: string): GeneratedEvent[] {
  const results: GeneratedEvent[] = [
    {
      filename: `gml_Object_o_pass_skill_${name}_Create_0.gml`,
      code: genPassiveCreate(name, displayName, skill, treeName),
    },
    {
      filename: `gml_Object_o_pass_skill_${name}_Other_17.gml`,
      code: genPassiveOther17(skill),
    },
  ];

  // Other_13 — on-cast hook
  const onCast = skill.events?.onCast;
  if (onCast) {
    results.push({
      filename: `gml_Object_o_pass_skill_${name}_Other_13.gml`,
      code: onCast,
    });
  }

  // Other_19 — on-kill hook
  const onKill = skill.events?.onKill;
  if (onKill) {
    results.push({
      filename: `gml_Object_o_pass_skill_${name}_Other_19.gml`,
      code: onKill,
    });
  }

  // Other_20 — pre-attack hook
  const preAttack = skill.events?.preAttack;
  if (preAttack) {
    results.push({
      filename: `gml_Object_o_pass_skill_${name}_Other_20.gml`,
      code: preAttack,
    });
  }

  return results;
}

function genPassiveCreate(name: string, displayName: string, skill: PassiveSkill, treeName?: string): string {
  const lines: string[] = [];
  lines.push("event_inherited();");
  lines.push(`scr_skill_atr("${name}");`);

  const unlock = skill.unlock;
  const attrKeys = Object.keys(unlock.attributeRequirements);
  if (attrKeys.length > 0) {
    const namesArr = attrKeys.map((k) => `"${k}"`).join(", ");
    lines.push(`attributes_names_to_open = [${namesArr}];`);
    const maxVal = Math.max(...Object.values(unlock.attributeRequirements));
    lines.push(`attributes_value_to_open = ${maxVal};`);
  }
  if (unlock.levelRequired > 0) {
    lines.push(`level_to_open = ${unlock.levelRequired};`);
  }
  if (unlock.tier > 1) {
    const prevTier = unlock.tier - 1;
    if (treeName) {
      lines.push(`tier_to_open = global.${treeName}_tier${prevTier};`);
    } else {
      lines.push(`tier_to_open = /* global.<tree>_tier${prevTier} */;`);
    }
  }

  if (skill.weapon) {
    lines.push(`weapon = "${skill.weapon}";`);
  }

  return lines.join("\n");
}

function genPassiveOther17(skill: PassiveSkill): string {
  // Custom statRecalc overrides formula-based generation
  if (skill.events?.statRecalc) {
    return skill.events.statRecalc;
  }

  if (skill.formulas.length === 0) {
    return "event_inherited();";
  }

  const lines: string[] = [];
  lines.push("if (is_open)");
  lines.push("{");
  for (const f of skill.formulas) {
    lines.push(`    ds_map_replace(data, "${f.stat}", ${exprToGml(f.expr)});`);
  }
  lines.push("}");
  lines.push("event_inherited();");
  return lines.join("\n");
}

// ── Helpers ─────────────────────────────────────────────────

/** Infer attribute names from formula refs (owner.STR → "STR") */
function inferAttributes(formulas: StatFormula[]): string[] {
  const attrs = new Set<string>();
  for (const f of formulas) {
    collectRefs(f.expr, attrs);
  }
  return [...attrs].sort();
}

function collectRefs(expr: import("../schema").Expr, attrs: Set<string>): void {
  switch (expr.t) {
    case "ref":
      if (expr.path.startsWith("owner.")) {
        attrs.add(expr.path.slice(6));
      }
      break;
    case "binop":
      collectRefs(expr.l, attrs);
      collectRefs(expr.r, attrs);
      break;
    case "unop":
      collectRefs(expr.e, attrs);
      break;
    case "call":
      for (const a of expr.args) collectRefs(a, attrs);
      break;
    case "cond":
      collectRefs(expr.test, attrs);
      collectRefs(expr.then, attrs);
      collectRefs(expr.else, attrs);
      break;
  }
}
