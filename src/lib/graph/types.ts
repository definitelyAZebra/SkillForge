/**
 * Canvas graph types — the data model for a hook's visual node graph.
 *
 * Design:
 *   - Statements form ordered blocks (arrays of node IDs).
 *   - Block ordering replaces execution edges — no exec pins needed.
 *   - Simple "atom" expressions are inlined in parent node data.
 *   - Complex expressions become separate nodes connected via data edges.
 *   - Compatible with Svelte Flow's Node/Edge shape for trivial UI binding.
 */

import type { GmlExpr, GmlVar } from "../codegen/gml-ast";

// ═══════════════════════════════════════════════════════════════
// Graph primitives
// ═══════════════════════════════════════════════════════════════

/** A node in the canvas graph. */
export interface CanvasNode {
  readonly id: string;
  /** AST node type: "if", "assign", "call", "binary", "num", etc. */
  readonly type: string;
  readonly position: { x: number; y: number };
  /**
   * Type-specific payload. Contains:
   *   - Inline atom expressions for data-in ports (full GmlExpr objects)
   *   - Block arrays (string[]) for sub-blocks (thenBlock, bodyBlock, etc.)
   *   - Scalar fields (op, fn, names, code, etc.)
   */
  readonly data: Record<string, unknown>;
}

/** A data-flow edge connecting an expression node's output to an input port. */
export interface CanvasEdge {
  readonly id: string;
  readonly source: string;
  readonly sourceHandle: string; // typically "out"
  readonly target: string;
  readonly targetHandle: string; // port name: "cond", "lhs", "rhs", "arg0", etc.
}

/** A complete canvas representing one hook's logic. */
export interface CanvasGraph {
  readonly nodes: CanvasNode[];
  readonly edges: CanvasEdge[];
  /** Ordered statement node IDs for the top-level block. */
  readonly root: string[];
}

// ═══════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════

/** Statement type discriminators (GmlStmt types that are NOT pure expressions). */
export const STMT_TYPES: ReadonlySet<string> = new Set([
  "block",
  "if",
  "assign",
  "compound",
  "prefix",
  "postfix",
  "call", // call can be both stmt and expr; context determines usage
  "with",
  "for",
  "while",
  "repeat",
  "do_until",
  "switch",
  "exit",
  "return",
  "break",
  "continue",
  "var_decl",
  "var_block",
  "raw",
]);

/**
 * Is this expression an "atom" that should be inlined into the parent node's data?
 *
 * Atoms: literals, simple variables (no chained access / subscripts),
 * instance refs, named constants, raw escape hatches.
 *
 * Non-atoms (separate nodes): binary, unary, call, ternary, short_circuit,
 * nullish, array_init, and vars with chained access or subscripts.
 */
export function isAtomExpr(expr: GmlExpr): boolean {
  switch (expr.t) {
    case "num":
    case "str":
    case "bool":
    case "inst":
    case "asset":
    case "predefined":
    case "predefined_multi":
    case "macro":
    case "enum":
    case "raw_expr":
    case "fn_ref":
      return true;
    case "var":
      return !(expr as GmlVar).left && !((expr as GmlVar).indices?.length);
    default:
      return false;
  }
}
