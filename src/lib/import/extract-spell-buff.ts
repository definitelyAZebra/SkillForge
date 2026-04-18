/**
 * Extract spell/buff Create_0 params from datamine AST.
 *
 * Spell Create_0 pattern (target/shell/birth):
 *   event_inherited();
 *   [init calls: scr_damage_init(), scr_light_off(), ...]
 *   key = value; ...
 *   [scr_audio_play_at(choose(snd1, snd2, ...))]
 *
 * Buff Create_0 pattern:
 *   event_inherited();
 *   key = value; ...   (preBuffAtr)
 *   scr_buff_atr();
 *   key = value; ...   (postBuffAtr)
 *
 * Values are stored as raw GmlExpr nodes. Numeric object/sound refs
 * should be resolved via resolveBodyRefs before calling these extractors.
 */

import type { ResolveMaps } from "./resolve";

// ─── Types ─────────────────────────────────────────────────────

/** A simple key-value assignment from Create_0 */
export interface MetaAssign {
  readonly name: string;
  readonly value: unknown; // GmlExpr — stored as-is
}

export interface SpellCreateMeta {
  readonly spellInitCalls?: string[];
  readonly spellAssigns?: MetaAssign[];
  readonly spellAudioChoose?: unknown[]; // GmlExpr[]
}

export interface BuffCreateMeta {
  readonly buffPreAtr?: MetaAssign[];
  readonly buffPostAtr?: MetaAssign[];
}

// ─── Spell Create_0 extractor ──────────────────────────────────

/**
 * Extract spellCreate params from a Create_0 AST block.
 * Works for target (o_advance), shell (o_cut_wave), birth (o_cut_wave_birth).
 */
export function extractSpellCreateMeta(block: any, _maps: ResolveMaps): SpellCreateMeta {
  const children: any[] = block.children ?? block;
  const meta: SpellCreateMeta = {};

  let idx = 0;

  // Skip event_inherited()
  if (idx < children.length && isCallTo(children[idx], "event_inherited")) {
    idx++;
  }

  // Collect init calls (scr_* with no args, before first assign)
  const initCalls: string[] = [];
  while (idx < children.length && isNoArgCall(children[idx])) {
    initCalls.push(children[idx].fn);
    idx++;
  }
  if (initCalls.length > 0) {
    (meta as any).spellInitCalls = initCalls;
  }

  // Collect assigns until audio or end
  const assigns: MetaAssign[] = [];
  while (idx < children.length) {
    const stmt = children[idx];

    // Check for scr_audio_play_at(choose(...))
    if (stmt.t === "call" && isAudioPlayAt(stmt)) {
      const chooseArg = stmt.args?.[0];
      if (chooseArg?.t === "call" && chooseArg.fn === "choose") {
        (meta as any).spellAudioChoose = chooseArg.args ?? [];
      }
      idx++;
      continue;
    }

    // Assign statement
    if (stmt.t === "assign" && stmt.lhs?.t === "var" && !stmt.local) {
      assigns.push({ name: stmt.lhs.name, value: stmt.rhs });
      idx++;
      continue;
    }

    // Unknown statement — skip
    idx++;
  }

  if (assigns.length > 0) {
    (meta as any).spellAssigns = assigns;
  }

  return meta;
}

// ─── Buff Create_0 extractor ───────────────────────────────────

/**
 * Extract buffCreate params from a Create_0 AST block.
 * Splits assigns at the scr_buff_atr() call.
 */
export function extractBuffCreateMeta(block: any, _maps: ResolveMaps): BuffCreateMeta | null {
  const children: any[] = block.children ?? block;
  const meta: BuffCreateMeta = {};

  let idx = 0;

  // Skip event_inherited()
  if (idx < children.length && isCallTo(children[idx], "event_inherited")) {
    idx++;
  }

  // If only event_inherited(), nothing to extract (trivial Create_0)
  if (idx >= children.length) return null;

  // Collect preBuffAtr assigns until scr_buff_atr()
  const preAtr: MetaAssign[] = [];
  while (idx < children.length && !isCallTo(children[idx], "scr_buff_atr")) {
    const stmt = children[idx];
    if (stmt.t === "assign" && stmt.lhs?.t === "var" && !stmt.local) {
      preAtr.push({ name: stmt.lhs.name, value: stmt.rhs });
    }
    idx++;
  }

  // Skip scr_buff_atr()
  if (idx < children.length && isCallTo(children[idx], "scr_buff_atr")) {
    idx++;
  } else {
    // No scr_buff_atr found — this might not be a buff Create_0
    return null;
  }

  // Collect postBuffAtr assigns
  const postAtr: MetaAssign[] = [];
  while (idx < children.length) {
    const stmt = children[idx];
    if (stmt.t === "assign" && stmt.lhs?.t === "var" && !stmt.local) {
      postAtr.push({ name: stmt.lhs.name, value: stmt.rhs });
    }
    idx++;
  }

  if (preAtr.length > 0) (meta as any).buffPreAtr = preAtr;
  if (postAtr.length > 0) (meta as any).buffPostAtr = postAtr;

  return meta;
}

// ─── Helpers ───────────────────────────────────────────────────

function isCallTo(stmt: any, fn: string): boolean {
  return stmt?.t === "call" && stmt.fn === fn;
}

function isNoArgCall(stmt: any): boolean {
  return stmt?.t === "call" && stmt.fn !== "event_inherited" &&
    (stmt.args?.length === 0 || !stmt.args);
}

function isAudioPlayAt(stmt: any): boolean {
  return stmt.fn === "scr_audio_play_at";
}
