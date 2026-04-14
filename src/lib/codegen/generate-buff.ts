/**
 * GML codegen for buff objects — Three-layer projection architecture.
 *
 * Layer 1: BLOCK_ALGEBRA.buffEvents — declarative: which events each kind targets
 * Layer 2: emitBlock()              — imperative: per-kind GML fragment generation
 * Layer 3: EVENT_ASSEMBLERS         — per-event boilerplate wrapping
 *
 * The generic loop collects behaviors per event via Layer 1, emits via Layer 2,
 * and wraps with boilerplate via Layer 3. New kinds only need:
 *   1. Add buffEvents to BLOCK_ALGEBRA
 *   2. Add a case to emitBlock (or the per-event assembler)
 */

import type { BuffFile, BuffData, BehaviorBlock } from "../schema";
import type { Expr } from "../schema/expr";
import type { GeneratedEvent } from "./generate-skill";
import { genEffect } from "./generate-skill";
import { exprToGml } from "./expr-to-gml";
import { BLOCK_ALGEBRA, type BuffEventSlot } from "../schema/block-algebra";

// ── Event processing order (determines output file ordering) ────────

const BUFF_EVENT_ORDER: BuffEventSlot[] = ["Other_15", "Other_10", "Alarm_2", "Other_21"];

// ── Per-event assemblers (Layer 3) ──────────────────────────────────

type Assembler = (blocks: BehaviorBlock[], buff: BuffData) => string;

const EVENT_ASSEMBLERS: Record<BuffEventSlot, Assembler> = {
  Other_15: assembleOther15,
  Other_10: assembleOther10,
  Alarm_2:  assembleAlarm2,
  Other_21: assembleOther21,
};

// ── Main entry point ────────────────────────────────────────────────

/**
 * Generate all GML event files for a buff.
 * Returns array of { filename, code } pairs.
 */
export function generateBuff(file: BuffFile): GeneratedEvent[] {
  const { meta, buff } = file.data;
  const name = meta.name;
  const results: GeneratedEvent[] = [];

  // ── Create_0 (always, config-driven) ───────────────────────

  results.push({
    filename: `gml_Object_o_b_${name}_Create_0.gml`,
    code: genBuffCreate(buff),
  });

  // ── Generic event loop (Layer 1 → 2 → 3) ──────────────────

  for (const event of BUFF_EVENT_ORDER) {
    // Layer 1: Collect behaviors targeting this event
    const blocks = collectBlocks(buff.behaviors, event);
    if (blocks.length === 0 || buff.customEvents?.[event]) continue;

    // Layer 2+3: Emit fragments and wrap with boilerplate
    results.push({
      filename: `gml_Object_o_b_${name}_${event}.gml`,
      code: EVENT_ASSEMBLERS[event](blocks, buff),
    });

    // Other_14 auto-generation: stage increment when staged buffs exist
    if (event === "Other_15" && buff.maxStage > 1 && !buff.customEvents?.Other_14) {
      results.push({
        filename: `gml_Object_o_b_${name}_Other_14.gml`,
        code: "stage++;\nevent_inherited();",
      });
    }
  }

  // ── Custom events (escape hatch) ───────────────────────────

  if (buff.customEvents) {
    for (const [eventName, gml] of Object.entries(buff.customEvents)) {
      results.push({
        filename: `gml_Object_o_b_${name}_${eventName}.gml`,
        code: gml,
      });
    }
  }

  return results;
}

// ── Layer 1: Block collection ───────────────────────────────────────

/** Collect behaviors that project to the given event slot. */
function collectBlocks(behaviors: BehaviorBlock[], event: BuffEventSlot): BehaviorBlock[] {
  const blocks: BehaviorBlock[] = [];
  for (const b of behaviors) {
    if (b.kind === "custom") {
      // Custom blocks without writes/reads go to Other_10 (per-turn heuristic).
      // TODO Phase 2: add explicit targetEvent field to custom blocks.
      if (event === "Other_10" && !b.writes) blocks.push(b);
    } else if (BLOCK_ALGEBRA[b.kind].buffEvents.includes(event)) {
      blocks.push(b);
    }
  }
  return blocks;
}

// ── Layer 3: Per-event assemblers ───────────────────────────────────

function assembleOther15(blocks: BehaviorBlock[], buff: BuffData): string {
  const lines: string[] = [];
  const mapFn = buff.clearDataMap ? "ds_map_add" : "ds_map_replace";

  lines.push("event_inherited();");
  lines.push("with (target)");
  lines.push("{");

  if (buff.clearDataMap) {
    lines.push("    ds_map_clear(other.data);");
  }

  for (const block of blocks) {
    if (block.kind !== "stage_scaling_stat") continue;
    // Inside `with (target)`, buff-own variables need `other.` prefix.
    lines.push(`    ${mapFn}(other.data, "${block.stat}", ${exprToGml(prefixBareRefs(block.expr))});`);
  }

  lines.push("}");
  return lines.join("\n");
}

function assembleOther10(blocks: BehaviorBlock[]): string {
  const lines: string[] = [];

  for (const block of blocks) {
    switch (block.kind) {
      case "per_turn_heal": {
        const target = block.target ?? "owner";
        const fn = block.healType === "mp" ? "scr_restore_mp" : "scr_restore_hp";
        lines.push(`${fn}(${target}, ${exprToGml(block.amount)});`);
        break;
      }
      case "per_turn_body_heal":
        lines.push(`scr_restore_body(${exprToGml(block.amount)});`);
        break;
      case "custom":
        for (const line of block.gml.split("\n")) lines.push(line);
        break;
      default:
        // Shared kinds (apply_buff, chance_effect, knockback, etc.)
        // Shared kinds — delegate to unified emitter.
        genEffect(block, lines, "");
        break;
    }
  }

  lines.push("event_inherited();");
  return lines.join("\n");
}

function assembleAlarm2(blocks: BehaviorBlock[]): string {
  const lines: string[] = [];

  for (const block of blocks) {
    if (block.kind !== "init_stat") continue;
    lines.push(`${block.stat} = ${exprToGml(block.value)};`);
  }

  lines.push("event_inherited();");
  return lines.join("\n");
}

function assembleOther21(blocks: BehaviorBlock[]): string {
  const lines: string[] = [];

  for (const block of blocks) {
    if (block.kind !== "animation") continue;
    const target = block.target ?? "owner";
    lines.push(`with (${target})`);
    lines.push("{");
    lines.push(`    scr_guiAnimation_ext(x, y, ${block.animId}, 1, 1);`);
    lines.push("}");
  }

  return lines.join("\n");
}

// ── Create_0 (config-driven, not behavior-projected) ────────────────

function genBuffCreate(buff: BuffData): string {
  const lines: string[] = [];

  lines.push("event_inherited();");

  if (buff.useBuffAtr !== false) {
    lines.push("scr_buff_atr();");
  }

  if (buff.stack != null) {
    lines.push(`stack = ${buff.stack};`);
  }

  lines.push("stage = 1;");
  lines.push(`max_stage = ${buff.maxStage};`);

  if (buff.sound != null) {
    lines.push(`buff_snd = ${buff.sound};`);
  }

  lines.push(`max_duration = ${buff.maxDuration};`);

  if (buff.haveDuration === false) {
    lines.push("have_duration = false;");
  }

  if (buff.canSave === false) {
    lines.push("can_save = false;");
  }

  if (buff.weapon != null) {
    lines.push(`weapon = "${buff.weapon}";`);
  }

  if (buff.extraCreateVars) {
    for (const [key, value] of Object.entries(buff.extraCreateVars)) {
      lines.push(`${key} = ${value};`);
    }
  }

  return lines.join("\n");
}

// ── Helpers ─────────────────────────────────────────────────────────

/** Prepend `other.` to bare refs (no dot) so they resolve to the buff inside `with (target)` */
function prefixBareRefs(expr: Expr): Expr {
  switch (expr.t) {
    case "ref":
      return expr.path.includes(".") ? expr : { t: "ref", path: `other.${expr.path}` };
    case "binop":
      return { t: "binop", op: expr.op, l: prefixBareRefs(expr.l), r: prefixBareRefs(expr.r) };
    case "unop":
      return { t: "unop", op: expr.op, e: prefixBareRefs(expr.e) };
    case "call":
      return { t: "call", fn: expr.fn, args: expr.args.map(prefixBareRefs) };
    case "cond":
      return { t: "cond", test: prefixBareRefs(expr.test), then: prefixBareRefs(expr.then), else: prefixBareRefs(expr.else) };
    default:
      return expr;
  }
}
