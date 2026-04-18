/**
 * recognize-macros.ts — Template-based macro recognition engine.
 *
 * Replaces raw GML AST patterns with GmlMacroCall nodes by matching against
 * templates generated from MacroDef.expand() with HOLE sentinels.
 *
 * This is the reverse of MacroDef.expand(): from expanded AST back to macro_call.
 *
 * Algorithm:
 *   1. At each block level, try all recognizers (composites first, then leaves)
 *   2. findSubsequence matches template stmts against the block's children
 *   3. Matched sub-sequences are replaced with macro_call nodes
 *   4. For containers, captured children are recursively recognized
 *   5. For remaining compound stmts, recurse into their sub-blocks
 *
 * Recognized patterns:
 *   Leaves: triggerPassive, triggerBuff, skillAttack, hitVfx, createImpact,
 *           tempEffectSelf, hitDisplacement
 *   Composites: meleeStrike (if(turn_count==1) + localDecls + with(owner) + effects)
 *   Containers: projectileAttack (with(owner) { attack + children + atr_calc })
 */

import type { GmlStmt, GmlExpr, GmlMacroCall } from "../codegen/gml-ast";
import {
  findSubsequence,
  HOLE,
  HOLE_SEQ,
  HOLE_CHILDREN,
  type Bindings,
} from "./match-template";
import {
  // Expand functions — called with HOLE sentinels to auto-generate templates
  triggerPassive,
  triggerBuff,
  skillAttack,
  hitVfx,
  createImpact,
  tempEffectSelf,
  hitDisplacement,
  projectileAttack,
  // Builder helpers — for manual meleeStrike template
  v,
  lv,
  num,
  call,
  bin,
  assign,
  block,
  ifStmt,
  withStmt,
  shortCircuit,
  otherVar,
} from "../macros/index";

// ═══════════════════════════════════════════════════════════════
// Type-unsafe sentinel casts for template construction.
// HOLE sentinels are not valid GmlExpr/GmlStmt, but flow through
// expand() as opaque data and end up in the right structural position.
// ═══════════════════════════════════════════════════════════════

const H = (name: string) => HOLE(name) as unknown as GmlExpr;
const HS = (name: string) => HOLE_SEQ(name) as unknown as GmlStmt;
const HC = (name: string) => HOLE_CHILDREN(name) as unknown as GmlStmt;

// ═══════════════════════════════════════════════════════════════
// Recognizer interface
// ═══════════════════════════════════════════════════════════════

interface MacroRecognizer {
  /** Macro id (must match MacroDef.id in registry). */
  id: string;
  /** Template stmts with HOLE/HOLE_SEQ/HOLE_CHILDREN sentinels. */
  template: unknown[];
  /** Convert match bindings → GmlMacroCall. */
  toMacroCall: (bindings: Bindings) => GmlMacroCall;
}

// ═══════════════════════════════════════════════════════════════
// Composite recognizer — meleeStrike
//
// Manual template because onHitEffects is a variable-length struct_list
// that generates correlated localDecls + scr_temp_effect_update calls.
// ═══════════════════════════════════════════════════════════════

const meleeStrikeRecognizer: MacroRecognizer = {
  id: "meleeStrike",
  template: [
    ifStmt(
      bin("==", v("turn_count"), num(1)),
      block(
        HS("localDecls"),
        assign(lv("_target"), v("target"), true),
        assign(lv("_object_index"), v("object_index"), true),
        withStmt(
          v("owner"),
          assign(lv("hit"), call("scr_skill_attack", H("attackStyle")), true),
          call("scr_hit_deformation", otherVar("target"), H("hitVfx")),
          ifStmt(
            shortCircuit("&&", lv("hit"), v("is_deal_damage")),
            block(HS("effectCalls")),
          ),
        ),
      ),
    ),
  ],
  toMacroCall: (b) => {
    const localDecls = (b.get("localDecls") ?? []) as any[];
    const effectCalls = (b.get("effectCalls") ?? []) as any[];

    // Build localName → value formula map from local var declarations
    const localMap = new Map<string, unknown>();
    for (const decl of localDecls) {
      localMap.set(decl.lhs.name, decl.rhs);
    }

    // Reconstruct onHitEffects struct_list from correlated decls + calls
    const onHitEffects = effectCalls.map((c: any) => {
      const stat = c.args[2];
      const negLocalRef = c.args[3]; // unary("-", lv("_xxx"))
      const localName: string | undefined = negLocalRef?.value?.name;
      const value = localName ? localMap.get(localName) : undefined;
      return {
        stat,
        value: value ?? negLocalRef,
        duration: c.args[4],
        stacks: c.args[5],
      };
    });

    return {
      t: "macro_call",
      macro: "meleeStrike",
      args: {
        attackStyle: b.get("attackStyle"),
        hitVfx: b.get("hitVfx"),
        onHitEffects,
      },
    };
  },
};

// ═══════════════════════════════════════════════════════════════
// Container recognizers — projectileAttack
//
// Two variants: with atrCalcCombat (more specific, tried first)
// and without atrCalcCombat.
// ═══════════════════════════════════════════════════════════════

const projectileAttackWithAtr: MacroRecognizer = {
  id: "projectileAttack",
  template: projectileAttack(H("weaponType"), [HC("body")], { atrCalcCombat: true }),
  toMacroCall: (b) => ({
    t: "macro_call",
    macro: "projectileAttack",
    args: {
      weaponType: b.get("weaponType"),
      atrCalcCombat: { t: "bool", value: true } as GmlExpr,
    },
    children: (b.get("body") ?? []) as GmlStmt[],
  }),
};

const projectileAttackNoAtr: MacroRecognizer = {
  id: "projectileAttack",
  template: projectileAttack(H("weaponType"), [HC("body")], { atrCalcCombat: false }),
  toMacroCall: (b) => ({
    t: "macro_call",
    macro: "projectileAttack",
    args: {
      weaponType: b.get("weaponType"),
      atrCalcCombat: { t: "bool", value: false } as GmlExpr,
    },
    children: (b.get("body") ?? []) as GmlStmt[],
  }),
};

// ═══════════════════════════════════════════════════════════════
// Leaf recognizers — auto-generated from expand() + HOLE sentinels
// ═══════════════════════════════════════════════════════════════

const leafRecognizers: MacroRecognizer[] = [
  {
    id: "triggerPassive",
    template: triggerPassive(H("passive")),
    toMacroCall: (b) => ({
      t: "macro_call",
      macro: "triggerPassive",
      args: { passive: b.get("passive") },
    }),
  },
  {
    id: "triggerBuff",
    template: triggerBuff(H("buff")),
    toMacroCall: (b) => ({
      t: "macro_call",
      macro: "triggerBuff",
      args: { buff: b.get("buff") },
    }),
  },
  // skillAttack — assigned form: var hit = scr_skill_attack(type)
  {
    id: "skillAttack",
    template: skillAttack(H("weaponType")),
    toMacroCall: (b) => ({
      t: "macro_call",
      macro: "skillAttack",
      args: { weaponType: b.get("weaponType") },
    }),
  },
  // skillAttack — bare call form: scr_skill_attack(type)
  {
    id: "skillAttack",
    template: [call("scr_skill_attack", H("weaponType"))],
    toMacroCall: (b) => ({
      t: "macro_call",
      macro: "skillAttack",
      args: { weaponType: b.get("weaponType") },
    }),
  },
  // hitVfx — with vfxObjectId (more specific, try first)
  {
    id: "hitVfx",
    template: hitVfx(H("vfxObjectId")),
    toMacroCall: (b) => ({
      t: "macro_call",
      macro: "hitVfx",
      args: { vfxObjectId: b.get("vfxObjectId") },
    }),
  },
  // hitVfx — without vfxObjectId
  {
    id: "hitVfx",
    template: hitVfx(),
    toMacroCall: () => ({
      t: "macro_call",
      macro: "hitVfx",
      args: {},
    }),
  },
  {
    id: "createImpact",
    template: createImpact(),
    toMacroCall: () => ({
      t: "macro_call",
      macro: "createImpact",
      args: {},
    }),
  },
  {
    id: "tempEffectSelf",
    template: tempEffectSelf({
      stat: H("stat"),
      value: H("value"),
      duration: H("duration"),
      stacks: H("stacks"),
    }),
    toMacroCall: (b) => ({
      t: "macro_call",
      macro: "tempEffectSelf",
      args: {
        stat: b.get("stat"),
        value: b.get("value"),
        duration: b.get("duration"),
        stacks: b.get("stacks"),
      },
    }),
  },
  {
    id: "hitDisplacement",
    template: hitDisplacement(H("amount")),
    toMacroCall: (b) => ({
      t: "macro_call",
      macro: "hitDisplacement",
      args: { amount: b.get("amount") },
    }),
  },
];

// ═══════════════════════════════════════════════════════════════
// All recognizers — composites first (most specific), then leaves
// ═══════════════════════════════════════════════════════════════

const ALL_RECOGNIZERS: MacroRecognizer[] = [
  meleeStrikeRecognizer,
  projectileAttackWithAtr,
  projectileAttackNoAtr,
  ...leafRecognizers,
];

// ═══════════════════════════════════════════════════════════════
// Recognition engine
// ═══════════════════════════════════════════════════════════════

/**
 * Walk a handler body and replace recognized GML patterns with macro_call nodes.
 * Uses template-based subsequence matching with recursive descent.
 */
export function recognizeMacros(body: GmlStmt[]): GmlStmt[] {
  // Phase 1: Apply all recognizers at this level
  let stmts = applyAll(body, ALL_RECOGNIZERS);

  // Phase 2: Recurse into remaining compound stmts + container children
  stmts = stmts.map((stmt) => {
    if (stmt.t === "macro_call") {
      const mc = stmt as GmlMacroCall;
      if (mc.children?.length) {
        return { ...mc, children: recognizeMacros([...mc.children]) };
      }
      return stmt;
    }
    return recurseInto(stmt);
  });

  return stmts;
}

/**
 * Try all recognizers repeatedly until no more matches.
 * Each pass restarts from the first recognizer to handle cascading matches.
 */
function applyAll(stmts: GmlStmt[], recognizers: readonly MacroRecognizer[]): GmlStmt[] {
  let changed = true;
  while (changed) {
    changed = false;
    for (const rec of recognizers) {
      const match = findSubsequence(rec.template, stmts);
      if (match) {
        const macroCall = rec.toMacroCall(match.bindings);
        stmts = [
          ...stmts.slice(0, match.start),
          macroCall as unknown as GmlStmt,
          ...stmts.slice(match.start + match.length),
        ];
        changed = true;
        break; // restart from first recognizer
      }
    }
  }
  return stmts;
}

/** Recurse into compound stmt types (if, with, for, switch, block). */
function recurseInto(s: GmlStmt): GmlStmt {
  switch (s.t) {
    case "if": {
      const si = s as any;
      const newThen = si.then
        ? { ...si.then, children: recognizeMacros(si.then.children ?? []) }
        : si.then;
      const newElse = si.else
        ? { ...si.else, children: recognizeMacros(si.else.children ?? []) }
        : si.elseBody
          ? { ...si.elseBody, children: recognizeMacros(si.elseBody.children ?? []) }
          : undefined;
      if (si.else) return { ...si, then: newThen, else: newElse };
      if (si.elseBody) return { ...si, then: newThen, elseBody: newElse };
      return { ...si, then: newThen };
    }
    case "with": {
      const sw = s as any;
      const newBody = sw.body
        ? { ...sw.body, children: recognizeMacros(sw.body.children ?? []) }
        : sw.body;
      return { ...sw, body: newBody };
    }
    case "switch": {
      const ss = s as any;
      const newBody = ss.body
        ? { ...ss.body, children: recognizeMacros(ss.body.children ?? []) }
        : ss.body;
      return { ...ss, body: newBody };
    }
    case "for": {
      const sf = s as any;
      const newBody = sf.body
        ? { ...sf.body, children: recognizeMacros(sf.body.children ?? []) }
        : sf.body;
      return { ...sf, body: newBody };
    }
    case "block": {
      const sb = s as any;
      return { ...sb, children: recognizeMacros(sb.children ?? []) };
    }
    default:
      return s;
  }
}
