/**
 * Event assembler — merges hook boilerplate + canvas body into a complete GML event.
 *
 * This is the core codegen pipeline:
 *   1. Look up (kind, hook) boilerplate from hook-boilerplate.ts
 *   2. Apply prefix + wrapBody + suffix around the modder's canvas body
 *   3. Post-process: inject scr_atr_calc_combat after tempEffectSelf calls
 *
 * The output is a flat GmlStmt[] ready for the GML printer.
 */

import type { GmlStmt, GmlMacroCall, GmlExpr } from "./gml-ast";
import type { EntityMeta, EntityKindValue } from "../schema/entity";
import { generateHookBoilerplate } from "./hook-boilerplate";
import { MACRO_REGISTRY } from "../macros/registry";

// ═══════════════════════════════════════════════════════════════
// Main entry point
// ═══════════════════════════════════════════════════════════════

export interface AssembleContext {
  readonly kind: EntityKindValue;
  readonly hook: string;
  readonly meta?: EntityMeta;
  readonly weaponType?: GmlExpr;
}

/**
 * Assemble a complete GML event handler from canvas body + boilerplate.
 *
 * @param ctx — entity context (kind, hook, meta)
 * @param canvasBody — the modder's canvas body (AST stmts, may contain macro_call nodes)
 * @returns Complete event handler body ready for GML printing
 */
export function assembleEvent(ctx: AssembleContext, canvasBody: readonly GmlStmt[]): GmlStmt[] {
  const bp = generateHookBoilerplate(ctx);

  // Expand macro_call nodes in canvas body
  const expandedBody = expandMacros([...canvasBody]);

  // Apply wrap if present (e.g. AoE zone skip)
  const wrappedBody = bp.wrapBody
    ? bp.wrapBody(expandedBody)
    : expandedBody;

  // Assemble: prefix + wrapped body + suffix
  const result = [
    ...bp.prefix,
    ...wrappedBody,
    ...bp.suffix,
  ];

  return result;
}

// ═══════════════════════════════════════════════════════════════
// Macro expansion
// ═══════════════════════════════════════════════════════════════

/**
 * Recursively expand macro_call nodes into raw GML AST.
 */
function expandMacros(stmts: GmlStmt[]): GmlStmt[] {
  const result: GmlStmt[] = [];
  for (const stmt of stmts) {
    if (isMacroCall(stmt)) {
      const expanded = expandOneMacro(stmt);
      result.push(...expanded);
    } else {
      result.push(expandMacrosInStmt(stmt));
    }
  }
  return result;
}

function isMacroCall(stmt: GmlStmt): stmt is GmlMacroCall {
  return "t" in stmt && stmt.t === "macro_call";
}

function expandOneMacro(mc: GmlMacroCall): GmlStmt[] {
  const def = MACRO_REGISTRY.find((m) => m.id === mc.macro);
  if (!def) {
    throw new Error(`Unknown macro: ${mc.macro}`);
  }
  const children = mc.children ? expandMacros([...mc.children]) : undefined;
  return def.expand(mc.args as Record<string, any>, children);
}

/**
 * Recurse into control-flow statements to expand nested macro_calls.
 */
function expandMacrosInStmt(stmt: GmlStmt): GmlStmt {
  if (!("t" in stmt)) return stmt;
  switch (stmt.t) {
    case "block":
      return { ...stmt, children: expandMacros([...stmt.children]) };
    case "if":
      return {
        ...stmt,
        then: { t: "block", children: expandMacros([...stmt.then.children]) },
        else: stmt.else
          ? { t: "block", children: expandMacros([...stmt.else.children]) }
          : undefined,
      };
    case "with":
      return {
        ...stmt,
        body: { t: "block", children: expandMacros([...stmt.body.children]) },
      };
    case "for":
      return {
        ...stmt,
        body: { t: "block", children: expandMacros([...stmt.body.children]) },
      };
    default:
      return stmt;
  }
}
