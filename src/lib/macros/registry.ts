/**
 * Macro Registry — metadata for all macros, enabling:
 *   - UI rendering (icon, labelKey, param schema)
 *   - Hook scoping (which entity kind + hook allows this macro)
 *   - Codegen expansion (args → GmlStmt[])
 *
 * Each macro is a "domain request" — an ergonomic API for modders,
 * hiding GML implementation details behind a friendly interface.
 */

import type { EntityKindValue } from "$lib/schema/entity";
import type { GmlStmt, GmlExpr } from "$lib/codegen/gml-ast";
import {
  chargeHandler,
  triggerPassive,
  triggerBuff,
  skillAttack,
  hitVfx,
  createImpact,
  tempEffect,
  meleeStrike,
  formulaBlock,
  skillCreate,
  passiveCreate,
  statApply,
  icoCreate,
  spellCreate,
  buffCreate,
  buffDataAdd,
  tempEffectSelf,
  projectileAttack,
  combatImpact,
  hitDisplacement,
  statToLocalName,
  lv,
} from "./index";

// ═══════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════

/** Extract the string value from a GmlExpr (must be a str literal). */
function extractStr(e: GmlExpr): string {
  if (e && typeof e === 'object' && 't' in e && e.t === 'str') return (e as { t: 'str'; value: string }).value;
  return '';
}

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

/** Where a macro can be used: (entity kind, hook name). */
export interface MacroScope {
  readonly kind: EntityKindValue;
  readonly hook: string;
}

/**
 * Slot type for macro parameters.
 *
 * All macro params are AST — no scalar types. Values are stored as
 * GmlExpr / GmlExpr[] / GmlStmt[] and edited via ExprChip holes
 * or BlockView bodies, just like any other AST node.
 */
export type MacroSlotType =
  | "expr"        // Single GmlExpr — renders as ExprChip hole
  | "expr_list"   // GmlExpr[] — repeating ExprChip holes
  | "stmt_list"   // GmlStmt[] — nested block body (for container macros)
  | "struct_list"; // { [key]: GmlExpr }[] — list of records, each field is ExprChip

/** A single parameter slot for a macro. */
export interface MacroParamDef {
  readonly key: string;
  readonly labelKey: string;
  readonly slotType: MacroSlotType;
  /** For struct_list: field definitions within each item. */
  readonly itemFields?: readonly { readonly key: string; readonly labelKey: string }[];
}

/** Whether a macro wraps child stmts (container) or is self-contained (leaf). */
export type MacroShape = "leaf" | "container" | "handler";

/**
 * A macro definition — the complete metadata for one macro.
 *
 * `shape` determines rendering:
 * - "leaf": renders as a single card (no children)
 * - "container": renders with a body slot for child stmts
 * - "handler": generates an entire handler body (top-level only)
 */
export interface MacroDef {
  readonly id: string;
  readonly labelKey: string;
  /** One-line description for tooltips — i18n key. */
  readonly descriptionKey: string;
  readonly icon: string;
  readonly category: string;
  readonly shape: MacroShape;
  readonly scopes: readonly MacroScope[];
  readonly params: readonly MacroParamDef[];
  /** If set, display as `var {returnVar} = macro(...)` in block view. */
  readonly returnVar?: string;
  /** Expand macro args (+ children for container) into raw GmlStmt[]. */
  readonly expand: (args: Record<string, any>, children?: GmlStmt[]) => GmlStmt[];
}

// ═══════════════════════════════════════════════════════════════
// Registry — Domain Semantic Macros
// ═══════════════════════════════════════════════════════════════

const domainMacros: MacroDef[] = [
  {
    id: "chargeHandler",
    labelKey: "macro.charge_handler",
    descriptionKey: "macro.charge_handler.desc",
    icon: "⚡",
    category: "handler",
    shape: "container",
    scopes: [
      { kind: "target", hook: "onHit" },
    ],
    params: [
      { key: "stepDelay", labelKey: "param.step_delay", slotType: "expr" },
    ],
    expand: (args, children = []) => chargeHandler(children, { stepDelay: args.stepDelay as GmlExpr ?? undefined }),
  },
  {
    id: "triggerPassive",
    labelKey: "macro.trigger_passive",
    descriptionKey: "macro.trigger_passive.desc",
    icon: "🔵",
    category: "trigger",
    shape: "leaf",
    scopes: [
      { kind: "target", hook: "onHit" },
      { kind: "shell", hook: "onHit" },
    ],
    params: [
      { key: "passive", labelKey: "param.passive_skill", slotType: "expr" },
    ],
    expand: (args) => triggerPassive(args.passive as GmlExpr),
  },
  {
    id: "triggerBuff",
    labelKey: "macro.trigger_buff",
    descriptionKey: "macro.trigger_buff.desc",
    icon: "✨",
    category: "trigger",
    shape: "leaf",
    scopes: [
      { kind: "target", hook: "onHit" },
      { kind: "shell", hook: "onHit" },
    ],
    params: [
      { key: "buff", labelKey: "param.buff_id", slotType: "expr" },
    ],
    expand: (args) => triggerBuff(args.buff as GmlExpr),
  },
  {
    id: "meleeStrike",
    labelKey: "macro.melee_strike",
    descriptionKey: "macro.melee_strike.desc",
    icon: "⚔️",
    category: "combat",
    shape: "leaf",
    scopes: [
      { kind: "target", hook: "onHit" },
    ],
    params: [
      { key: "attackStyle", labelKey: "param.attack_style", slotType: "expr" },
      { key: "hitVfx", labelKey: "param.hit_vfx", slotType: "expr" },
      {
        key: "onHitEffects",
        labelKey: "param.on_hit_effects",
        slotType: "struct_list",
        itemFields: [
          { key: "stat", labelKey: "param.affected_stat" },
          { key: "value", labelKey: "param.effect_value" },
          { key: "duration", labelKey: "param.duration_turns" },
          { key: "stacks", labelKey: "param.stack_count" },
        ],
      },
    ],
    expand: (args) => meleeStrike({
      attackStyle: args.attackStyle as GmlExpr,
      hitVfx: args.hitVfx as GmlExpr,
      onHitEffects: (args.onHitEffects as Record<string, GmlExpr>[]).map((e) => ({
        stat: e.stat,
        localName: statToLocalName(extractStr(e.stat)),
        value: e.value,
        duration: e.duration,
        stacks: e.stacks,
      })),
    }),
  },
  // ── Independent combat primitives (decomposed from meleeStrike) ──
  {
    id: "skillAttack",
    labelKey: "macro.skill_attack",
    descriptionKey: "macro.skill_attack.desc",
    icon: "🗡️",
    category: "combat",
    shape: "leaf",
    returnVar: "hit",
    scopes: [
      { kind: "target", hook: "onHit" },
    ],
    params: [
      { key: "weaponType", labelKey: "param.weapon_type", slotType: "expr" },
    ],
    expand: (args) => skillAttack(args.weaponType as GmlExpr),
  },
  {
    id: "hitVfx",
    labelKey: "macro.hit_vfx",
    descriptionKey: "macro.hit_vfx.desc",
    icon: "💥",
    category: "combat",
    shape: "leaf",
    scopes: [
      { kind: "target", hook: "onHit" },
    ],
    params: [
      { key: "vfxObjectId", labelKey: "param.vfx_object_id", slotType: "expr" },
    ],
    expand: (args) => hitVfx(args.vfxObjectId as GmlExpr ?? undefined),
  },
  {
    id: "createImpact",
    labelKey: "macro.create_impact",
    descriptionKey: "macro.create_impact.desc",
    icon: "🎯",
    category: "combat",
    shape: "leaf",
    scopes: [
      { kind: "shell", hook: "onHit" },
      { kind: "target", hook: "onHit" },
    ],
    params: [],
    expand: () => createImpact(),
  },
  {
    id: "tempEffect",
    labelKey: "macro.temp_effect",
    descriptionKey: "macro.temp_effect.desc",
    icon: "🌡️",
    category: "combat",
    shape: "leaf",
    scopes: [
      { kind: "target", hook: "onHit" },
    ],
    params: [
      { key: "stat", labelKey: "param.affected_stat", slotType: "expr" },
      { key: "value", labelKey: "param.effect_value", slotType: "expr" },
      { key: "duration", labelKey: "param.duration_turns", slotType: "expr" },
      { key: "stacks", labelKey: "param.stack_count", slotType: "expr" },
    ],
    expand: (args) => tempEffect({
      stat: args.stat as GmlExpr,
      localVar: lv(statToLocalName(extractStr(args.stat as GmlExpr))),
      duration: args.duration as GmlExpr,
      stacks: args.stacks as GmlExpr,
    }),
  },
  // ── Projectile/AoE hit primitives ──
  {
    id: "tempEffectSelf",
    labelKey: "macro.temp_effect_self",
    descriptionKey: "macro.temp_effect_self.desc",
    icon: "🌡️",
    category: "combat",
    shape: "leaf",
    scopes: [
      { kind: "shell", hook: "onHit" },
      { kind: "aoe", hook: "onHit" },
    ],
    params: [
      { key: "stat", labelKey: "param.affected_stat", slotType: "expr" },
      { key: "value", labelKey: "param.effect_value", slotType: "expr" },
      { key: "duration", labelKey: "param.duration_turns", slotType: "expr" },
      { key: "stacks", labelKey: "param.stack_count", slotType: "expr" },
    ],
    expand: (args) => tempEffectSelf({
      stat: args.stat as GmlExpr,
      value: args.value as GmlExpr,
      duration: args.duration as GmlExpr,
      stacks: args.stacks as GmlExpr,
    }),
  },
  {
    id: "projectileAttack",
    labelKey: "macro.projectile_attack",
    descriptionKey: "macro.projectile_attack.desc",
    icon: "🗡️",
    category: "combat",
    shape: "container",
    scopes: [
      { kind: "shell", hook: "onHit" },
      { kind: "aoe", hook: "onHit" },
    ],
    params: [
      { key: "weaponType", labelKey: "param.weapon_type", slotType: "expr" },
      { key: "atrCalcCombat", labelKey: "param.atr_calc_combat", slotType: "expr" },
    ],
    expand: (args, children = []) => projectileAttack(args.weaponType as GmlExpr, children, {
      atrCalcCombat: args.atrCalcCombat ? (args.atrCalcCombat as { t: string; value: unknown }).value !== false : true,
    }),
  },
  {
    id: "combatImpact",
    labelKey: "macro.combat_impact",
    descriptionKey: "macro.combat_impact.desc",
    icon: "💫",
    category: "combat",
    shape: "leaf",
    scopes: [
      { kind: "shell", hook: "onHit" },
      { kind: "aoe", hook: "onHit" },
    ],
    params: [],
    expand: () => combatImpact(),
  },
  {
    id: "hitDisplacement",
    labelKey: "macro.hit_displacement",
    descriptionKey: "macro.hit_displacement.desc",
    icon: "〰️",
    category: "combat",
    shape: "leaf",
    scopes: [
      { kind: "shell", hook: "onHit" },
      { kind: "aoe", hook: "onHit" },
      { kind: "target", hook: "onHit" },
    ],
    params: [
      { key: "amount", labelKey: "param.displacement_amount", slotType: "expr" },
    ],
    expand: (args) => hitDisplacement(args.amount as GmlExpr),
  },
  // projectileHitHandler removed — logic moved to hook-level boilerplate
  // (codegen/hook-boilerplate.ts). Guard/category/offhand are now auto-injected
  // by assembleEvent() based on EntityMeta, not manually selected by modders.
];

// ═══════════════════════════════════════════════════════════════
// Registry — Pattern Macros (handler-level)
// ═══════════════════════════════════════════════════════════════

const patternMacros: MacroDef[] = [
  {
    id: "formulaBlock",
    labelKey: "macro.formula_block",
    descriptionKey: "macro.formula_block.desc",
    icon: "📊",
    category: "data",
    shape: "handler",
    scopes: [
      { kind: "passive", hook: "onFormula" },
      { kind: "buff", hook: "statRecalc" },
    ],
    params: [
      {
        key: "entries",
        labelKey: "param.formula_entries",
        slotType: "struct_list",
        itemFields: [
          { key: "key", labelKey: "param.stat_key" },
          { key: "formula", labelKey: "param.formula" },
        ],
      },
    ],
    expand: (args) => formulaBlock((args.entries as Record<string, GmlExpr>[]).map(e => ({ key: e.key, formula: e.formula }))),
  },
  {
    id: "skillCreate",
    labelKey: "macro.skill_create",
    descriptionKey: "macro.skill_create.desc",
    icon: "⭐",
    category: "init",
    shape: "handler",
    scopes: [
      { kind: "skill", hook: "onCreate" },
    ],
    params: [
      { key: "spriteTag", labelKey: "param.sprite_tag", slotType: "expr" },
      { key: "skill", labelKey: "param.skill_name", slotType: "expr" },
      { key: "mainSpell", labelKey: "param.main_spell", slotType: "expr" },
      { key: "attributes", labelKey: "param.attributes", slotType: "expr_list" },
      { key: "filter", labelKey: "param.filter", slotType: "expr" },
      { key: "deleteOnLine", labelKey: "param.delete_on_line", slotType: "expr" },
      { key: "targetGroup", labelKey: "param.target_group", slotType: "expr" },
      { key: "clickSnd", labelKey: "param.click_snd", slotType: "expr" },
    ],
    expand: (args) => skillCreate({
      spriteTag: args.spriteTag as GmlExpr,
      skill: args.skill as GmlExpr,
      mainSpell: args.mainSpell as GmlExpr,
      attributes: args.attributes as GmlExpr[],
      // Skill attribute fields come from EntityMeta trait form, not block editor
      filter: args.filter as GmlExpr ?? undefined,
      deleteOnLine: args.deleteOnLine ? (args.deleteOnLine as { t: string; value: unknown }).value as boolean : undefined,
      targetGroup: args.targetGroup as GmlExpr ?? undefined,
      clickSnd: args.clickSnd as GmlExpr ?? undefined,
    }),
  },
  {
    id: "passiveCreate",
    labelKey: "macro.passive_create",
    descriptionKey: "macro.passive_create.desc",
    icon: "🔵",
    category: "init",
    shape: "handler",
    scopes: [
      { kind: "passive", hook: "onCreate" },
    ],
    params: [
      { key: "skillAtr", labelKey: "param.skill_atr", slotType: "expr" },
      { key: "weapon", labelKey: "param.weapon_type", slotType: "expr" },
      { key: "unlockAttrs", labelKey: "param.unlock_attrs", slotType: "expr_list" },
      { key: "unlockAttrValue", labelKey: "param.unlock_attr_value", slotType: "expr" },
      { key: "unlockLevel", labelKey: "param.unlock_level", slotType: "expr" },
      { key: "unlockTier", labelKey: "param.unlock_tier", slotType: "expr" },
      { key: "addTurn", labelKey: "param.add_turn", slotType: "expr" },
    ],
    expand: (args) => passiveCreate({
      skillAtr: args.skillAtr as GmlExpr,
      weapon: args.weapon as GmlExpr,
      unlockAttrs: args.unlockAttrs as GmlExpr[] ?? undefined,
      unlockAttrValue: args.unlockAttrValue as GmlExpr ?? undefined,
      unlockLevel: args.unlockLevel as GmlExpr ?? undefined,
      unlockTier: args.unlockTier as GmlExpr ?? undefined,
      addTurn: args.addTurn as GmlExpr ?? undefined,
    }),
  },
  {
    id: "statApply",
    labelKey: "macro.stat_apply",
    descriptionKey: "macro.stat_apply.desc",
    icon: "📈",
    category: "stat",
    shape: "handler",
    scopes: [
      { kind: "passive", hook: "onCastFrame" }, // Other_25 — TODO: proper hook name
    ],
    params: [
      {
        key: "entries",
        labelKey: "param.stat_entries",
        slotType: "struct_list",
        itemFields: [
          { key: "localName", labelKey: "param.local_name" },
          { key: "formula", labelKey: "param.formula" },
          { key: "stat", labelKey: "param.stat" },
        ],
      },
    ],
    expand: (args) => statApply((args.entries as Record<string, GmlExpr>[]).map(e => ({
      localName: extractStr(e.localName),
      formula: e.formula,
      stat: extractStr(e.stat),
    }))),
  },
  {
    id: "icoCreate",
    labelKey: "macro.ico_create",
    descriptionKey: "macro.ico_create.desc",
    icon: "🎯",
    category: "init",
    shape: "handler",
    scopes: [
      { kind: "skill", hook: "onCreate" },
    ],
    params: [
      { key: "childSkill", labelKey: "param.child_skill", slotType: "expr" },
      { key: "unlockAttrs", labelKey: "param.unlock_attrs", slotType: "expr_list" },
      { key: "unlockAttrValue", labelKey: "param.unlock_attr_value", slotType: "expr" },
      { key: "unlockLevel", labelKey: "param.unlock_level", slotType: "expr" },
      { key: "unlockTier", labelKey: "param.unlock_tier", slotType: "expr" },
    ],
    expand: (args) => icoCreate({
      childSkill: args.childSkill as GmlExpr,
      unlockAttrs: args.unlockAttrs as GmlExpr[] ?? undefined,
      unlockAttrValue: args.unlockAttrValue as GmlExpr ?? undefined,
      unlockLevel: args.unlockLevel as GmlExpr ?? undefined,
      unlockTier: args.unlockTier as GmlExpr ?? undefined,
    }),
  },
  {
    id: "spellCreate",
    labelKey: "macro.spell_create",
    descriptionKey: "macro.spell_create.desc",
    icon: "✨",
    category: "init",
    shape: "handler",
    scopes: [
      { kind: "shell", hook: "onCreate" },
      { kind: "aoe", hook: "onCreate" },
      { kind: "impact", hook: "onCreate" },
      { kind: "target", hook: "onCreate" },
      { kind: "birth", hook: "onCreate" },
    ],
    params: [
      { key: "initCalls", labelKey: "param.init_calls", slotType: "expr_list" },
      {
        key: "assigns",
        labelKey: "param.assigns",
        slotType: "struct_list",
        itemFields: [
          { key: "name", labelKey: "param.var_name" },
          { key: "value", labelKey: "param.value" },
        ],
      },
      { key: "audioChoose", labelKey: "param.audio_choose", slotType: "expr_list" },
    ],
    expand: (args) => spellCreate({
      initCalls: args.initCalls ? (args.initCalls as GmlExpr[]).map(e => extractStr(e)) : undefined,
      assigns: (args.assigns as Record<string, GmlExpr>[]).map(e => ({ name: extractStr(e.name), value: e.value })),
      audioChoose: args.audioChoose as GmlExpr[] ?? undefined,
    }),
  },
  {
    id: "buffCreate",
    labelKey: "macro.buff_create",
    descriptionKey: "macro.buff_create.desc",
    icon: "🔮",
    category: "init",
    shape: "handler",
    scopes: [
      { kind: "buff", hook: "onCreate" },
    ],
    params: [
      {
        key: "preBuffAtr",
        labelKey: "param.pre_buff_atr",
        slotType: "struct_list",
        itemFields: [
          { key: "name", labelKey: "param.var_name" },
          { key: "value", labelKey: "param.value" },
        ],
      },
      {
        key: "postBuffAtr",
        labelKey: "param.post_buff_atr",
        slotType: "struct_list",
        itemFields: [
          { key: "name", labelKey: "param.var_name" },
          { key: "value", labelKey: "param.value" },
        ],
      },
    ],
    expand: (args) => buffCreate({
      preBuffAtr: (args.preBuffAtr as Record<string, GmlExpr>[]).map(e => ({ name: extractStr(e.name), value: e.value })),
      postBuffAtr: (args.postBuffAtr as Record<string, GmlExpr>[]).map(e => ({ name: extractStr(e.name), value: e.value })),
    }),
  },
  {
    id: "buffDataAdd",
    labelKey: "macro.buff_data_add",
    descriptionKey: "macro.buff_data_add.desc",
    icon: "📋",
    category: "data",
    shape: "handler",
    scopes: [
      { kind: "buff", hook: "onTick" }, // Alarm_2 — TODO: proper hook name
    ],
    params: [
      {
        key: "entries",
        labelKey: "param.data_entries",
        slotType: "struct_list",
        itemFields: [
          { key: "key", labelKey: "param.stat_key" },
          { key: "value", labelKey: "param.value" },
        ],
      },
    ],
    expand: (args) => buffDataAdd((args.entries as Record<string, GmlExpr>[]).map(e => ({ key: e.key, value: e.value }))),
  },
];

// ═══════════════════════════════════════════════════════════════
// Assembled registry
// ═══════════════════════════════════════════════════════════════

export const MACRO_REGISTRY: readonly MacroDef[] = [
  ...domainMacros,
  ...patternMacros,
];

/** Lookup a macro definition by id. */
export function getMacroDef(id: string): MacroDef | undefined {
  return MACRO_REGISTRY.find((m) => m.id === id);
}

/** Get all macros available for a given (kind, hook) scope. */
export function getMacrosForScope(
  kind: EntityKindValue,
  hook: string,
): readonly MacroDef[] {
  return MACRO_REGISTRY.filter((m) =>
    m.scopes.some((s) => s.kind === kind && s.hook === hook),
  );
}

/** Expand a macro_call AST node into raw GmlStmt[]. */
export function expandMacroCall(
  macroId: string,
  args: Record<string, any>,
  children?: GmlStmt[],
): GmlStmt[] {
  const def = getMacroDef(macroId);
  if (!def) throw new Error(`Unknown macro: ${macroId}`);
  return def.expand(args, children);
}
