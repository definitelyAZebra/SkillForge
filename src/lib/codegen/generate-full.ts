/**
 * Full project codegen — generates all GML code entries for all entities.
 *
 * Each entity+handler pair produces one code entry named:
 *   gml_Object_{objectName}_{gmlEvent}
 *
 * Skill entities are special: their Create_0 is auto-generated from traits
 * (no manual hooks needed). An accompanying ico object is also generated.
 *
 * This is the final output format consumed by CSX injection scripts.
 */

import type { Entity, EntityMeta } from "../schema/entity";
import type { EntityKindValue } from "../schema/entity";
import type { GmlStmt } from "./gml-ast";
import { resolveGmlEvent } from "../schema/hooks";
import { assembleEvent } from "./assemble-event";
import { printStmtStr } from "./gml-ast-printer";
import { skillCreate, icoCreate } from "../macros/index";
import { spellCreate, buffCreate } from "../macros/index";
import { str, num, gmlMacro, v } from "../macros/index";

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

export interface CodeEntry {
  /** Code entry name, e.g. "gml_Object_o_whirlwind_Other_10". */
  readonly name: string;
  /** Full GML source code for this event. */
  readonly code: string;
  /** Entity object name (for grouping). */
  readonly entityName: string;
  /** GML event id, e.g. "Other_10". */
  readonly event: string;
}

// ═══════════════════════════════════════════════════════════════
// Main entry point
// ═══════════════════════════════════════════════════════════════

/**
 * Generate all code entries for the project.
 *
 * Iterates every entity × handler, resolves the GML event,
 * assembles the full event body, and prints to GML source.
 * Skill entities get auto-generated Create_0 from traits + ico companion.
 */
export function generateFullProject(entities: readonly Entity[]): CodeEntry[] {
  const entries: CodeEntry[] = [];

  for (const entity of entities) {
    if (entity.kind === "skill") {
      // Skill: auto-generate from traits, no manual hooks
      entries.push(...generateSkillEntries(entity));
      continue;
    }

    // Spell Create_0 from meta (target, shell, birth)
    if (entity.meta?.spellAssigns) {
      entries.push(generateSpellCreate0(entity));
    }

    // Buff Create_0 from meta
    if (entity.meta?.buffPreAtr || entity.meta?.buffPostAtr) {
      entries.push(generateBuffCreate0(entity));
    }

    for (const handler of entity.handlers) {
      const gmlEvent = resolveGmlEvent(handler.hook, entity.kind as EntityKindValue);
      if (!gmlEvent) continue;

      const assembled = assembleEvent(
        { kind: entity.kind as EntityKindValue, hook: handler.hook, meta: entity.meta },
        handler.body,
      );

      const code = assembled.map((s) => printStmtStr(s)).join("\n") + "\n";

      entries.push({
        name: `gml_Object_${entity.objectName}_${gmlEvent}`,
        code,
        entityName: entity.objectName,
        event: gmlEvent,
      });
    }
  }

  return entries;
}

// ═══════════════════════════════════════════════════════════════
// Skill codegen from traits
// ═══════════════════════════════════════════════════════════════

function stmtsToCode(stmts: GmlStmt[]): string {
  return stmts.map((s) => printStmtStr(s)).join("\n") + "\n";
}

/**
 * Generate skill (o_skill_X) + ico (o_skill_X_ico) Create_0 from EntityMeta traits.
 */
function generateSkillEntries(entity: Entity): CodeEntry[] {
  const m = entity.meta ?? {};
  const entries: CodeEntry[] = [];

  // ── Skill Create_0 ──
  const skillStmts = skillCreate({
    spriteTag: str(m.spriteTag ?? ""),
    skill: str(m.skillName ?? ""),
    mainSpell: m.mainSpell ? gmlMacro(m.mainSpell) : v("undefined"),
    attributes: (m.attributes ?? []).map((a) => str(a)),
    targeting: m.targeting,
    range: m.range,
    cooldown: m.cooldown,
    manaCost: m.manaCost,
    duration: m.duration,
    aoeLength: m.aoeLength,
    aoeWidth: m.aoeWidth,
    isMovement: m.isMovement,
    isMovingZone: m.isMovingZone,
    bonusRange: m.bonusRange,
    skillClass: m.skillClass,
    metacategory: m.metacategory,
    branch: m.branch,
    pattern: m.pattern,
    validators: m.validators,
    isKnockback: m.isKnockback,
    isCrime: m.isCrime,
    fumble: m.fumble,
    armorPiercing: m.armorPiercing,
    categories: m.categories,
    tags: m.tags?.join(", ") || undefined,
    filter: m.filter ? v(m.filter) : undefined,
    deleteOnLine: m.deleteOnLine,
    targetGroup: m.targetGroup ? gmlMacro(m.targetGroup) : undefined,
    clickSnd: m.clickSnd ? gmlMacro(m.clickSnd) : undefined,
  });

  entries.push({
    name: `gml_Object_${entity.objectName}_Create_0`,
    code: stmtsToCode(skillStmts),
    entityName: entity.objectName,
    event: "Create_0",
  });

  // ── Ico Create_0 ──
  const icoName = entity.objectName + "_ico";
  const icoStmts = icoCreate({
    childSkill: gmlMacro(entity.objectName),
    unlockAttrs: m.unlockAttrs?.map((a) => str(a)),
    unlockAttrValue: m.unlockAttrValue !== undefined ? num(m.unlockAttrValue) : undefined,
    unlockLevel: m.unlockLevel !== undefined ? num(m.unlockLevel) : undefined,
    unlockTier: m.unlockTier ? v(m.unlockTier) : undefined,
  });

  entries.push({
    name: `gml_Object_${icoName}_Create_0`,
    code: stmtsToCode(icoStmts),
    entityName: icoName,
    event: "Create_0",
  });

  return entries;
}

// ═══════════════════════════════════════════════════════════════
// Spell/Buff Create_0 from meta
// ═══════════════════════════════════════════════════════════════

/**
 * Generate spell Create_0 (target/shell/birth) from EntityMeta.spellAssigns.
 */
function generateSpellCreate0(entity: Entity): CodeEntry {
  const m = entity.meta!;
  const stmts = spellCreate({
    initCalls: m.spellInitCalls,
    assigns: (m.spellAssigns ?? []).map((a) => ({
      name: a.name,
      value: a.value as any,
    })),
    audioChoose: m.spellAudioChoose as any[],
  });

  return {
    name: `gml_Object_${entity.objectName}_Create_0`,
    code: stmtsToCode(stmts),
    entityName: entity.objectName,
    event: "Create_0",
  };
}

/**
 * Generate buff Create_0 from EntityMeta.buffPreAtr/buffPostAtr.
 */
function generateBuffCreate0(entity: Entity): CodeEntry {
  const m = entity.meta!;
  const stmts = buffCreate({
    preBuffAtr: (m.buffPreAtr ?? []).map((a) => ({
      name: a.name,
      value: a.value as any,
    })),
    postBuffAtr: (m.buffPostAtr ?? []).map((a) => ({
      name: a.name,
      value: a.value as any,
    })),
  });

  return {
    name: `gml_Object_${entity.objectName}_Create_0`,
    code: stmtsToCode(stmts),
    entityName: entity.objectName,
    event: "Create_0",
  };
}
