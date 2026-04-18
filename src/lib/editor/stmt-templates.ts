/**
 * Stmt templates — factory functions that create placeholder AST nodes
 * for insertion via the stmt palette.
 */

import type {
  GmlStmt,
  GmlAssign,
  GmlIf,
  GmlWith,
  GmlCall,
  GmlExit,
  GmlReturn,
  GmlFor,
} from "$lib/codegen/gml-ast";
import { HOLE } from "$lib/codegen/gml-ast";

// ── Template factories ───────────────────────────────────────

export function assignTemplate(): GmlAssign {
  return { t: "assign", lhs: HOLE, rhs: HOLE };
}

export function localAssignTemplate(): GmlAssign {
  return { t: "assign", lhs: HOLE, rhs: HOLE, local: true };
}

export function callTemplate(): GmlCall {
  return { t: "call", fn: "function_name", args: [] };
}

export function ifTemplate(): GmlIf {
  return {
    t: "if",
    cond: HOLE,
    then: { t: "block", children: [] },
  };
}

export function ifElseTemplate(): GmlIf {
  return {
    t: "if",
    cond: HOLE,
    then: { t: "block", children: [] },
    else: { t: "block", children: [] },
  };
}

export function withTemplate(): GmlWith {
  return {
    t: "with",
    target: HOLE,
    body: { t: "block", children: [] },
  };
}

export function forTemplate(): GmlFor {
  return {
    t: "for",
    init: { t: "assign", lhs: { t: "var", name: "i" }, rhs: { t: "num", value: 0 }, local: true },
    cond: { t: "binary", op: "<", lhs: { t: "var", name: "i" }, rhs: { t: "num", value: 10 } },
    step: { t: "block", children: [{ t: "postfix", op: "++", target: { t: "var", name: "i" } }] },
    body: { t: "block", children: [] },
  };
}

export function exitTemplate(): GmlExit {
  return { t: "exit" };
}

export function returnTemplate(): GmlReturn {
  return { t: "return" };
}

// ── Palette items ────────────────────────────────────────────

export interface StmtPaletteItem {
  id: string;
  label: string;
  category: "basic" | "control" | "flow";
  icon: string;
  create: () => GmlStmt;
}

export const STMT_PALETTE: StmtPaletteItem[] = [
  // Basic
  { id: "assign", label: "赋值 x = value", category: "basic", icon: "=", create: assignTemplate },
  { id: "local", label: "局部变量 var x = value", category: "basic", icon: "v", create: localAssignTemplate },
  { id: "call", label: "函数调用 fn()", category: "basic", icon: "ƒ", create: callTemplate },
  // Control
  { id: "if", label: "if 条件", category: "control", icon: "?", create: ifTemplate },
  { id: "if_else", label: "if-else 分支", category: "control", icon: "⑂", create: ifElseTemplate },
  { id: "with", label: "with 作用域", category: "control", icon: "→", create: withTemplate },
  { id: "for", label: "for 循环", category: "control", icon: "↻", create: forTemplate },
  // Flow
  { id: "exit", label: "exit", category: "flow", icon: "⏎", create: exitTemplate },
  { id: "return", label: "return", category: "flow", icon: "↩", create: returnTemplate },
];
