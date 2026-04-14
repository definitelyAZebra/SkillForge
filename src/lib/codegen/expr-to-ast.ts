/** Expr → GmlExpr AST converter (parallel to expr-to-gml.ts) */

import type { Expr } from "../schema";
import type { GmlExpr } from "./gml-ast";
import { g } from "./gml-ast";

const PRECEDENCE: Record<string, number> = {
  "||": 1, "&&": 2,
  "==": 3, "!=": 3, "<": 3, ">": 3, "<=": 3, ">=": 3,
  "+": 4, "-": 4,
  "*": 5, "/": 5,
};

function prec(op: string): number {
  return PRECEDENCE[op] ?? 0;
}

/** Wrap child in group if needed for operator precedence (left-associative) */
function maybeParen(child: GmlExpr, childExpr: Expr, parentOp: string, side: "left" | "right"): GmlExpr {
  if (childExpr.t !== "binop") return child;
  const childPrec = prec(childExpr.op);
  const parentPrec = prec(parentOp);
  if (childPrec < parentPrec || (childPrec === parentPrec && side === "right")) {
    return { ...child, group: true as const };
  }
  return child;
}

/**
 * Convert a DSL Expr to a GmlExpr AST node.
 *
 * ref paths use dot notation: "owner.STR" → g.field(g.self("owner"), "STR")
 * Single-segment refs: "target" → g.self("target")
 */
export function exprToAst(expr: Expr): GmlExpr {
  switch (expr.t) {
    case "lit":
      if (typeof expr.v === "string") return g.str(expr.v);
      if (typeof expr.v === "boolean") return g.bool(expr.v);
      return g.num(expr.v);

    case "ref":
      return refPathToAst(expr.path);

    case "binop": {
      const l = maybeParen(exprToAst(expr.l), expr.l, expr.op, "left");
      const r = maybeParen(exprToAst(expr.r), expr.r, expr.op, "right");
      return g.binary(expr.op, l, r);
    }

    case "unop":
      return g.unary(expr.op, exprToAst(expr.e));

    case "call":
      return g.call(expr.fn, ...expr.args.map(exprToAst));

    case "cond":
      return { ...g.ternary(exprToAst(expr.test), exprToAst(expr.then), exprToAst(expr.else)), group: true as const };

    case "nearby_count":
      return g.call("scr_enemy_count_player", exprToAst(expr.range));

    case "buff_count":
      return g.call(
        "scr_instance_in_list",
        refPathToAst(expr.ref),
        g.field(g.self(expr.target ?? "target"), "buffs"),
        g.bool(false),
      );

    case "equip_ratio":
      throw new Error("equip_ratio Expr must be used as the value of a 'let' block, not in a standalone expression context");
  }
}

/**
 * Parse a dotted ref path into a GmlExpr.
 *
 * "owner"           → g.self("owner")
 * "owner.STR"       → g.field(g.self("owner"), "STR")
 * "target.hp_max"   → g.field(g.self("target"), "hp_max")
 * "a.b.c"           → g.field(g.field(g.self("a"), "b"), "c")
 */
export function refPathToAst(path: string): GmlExpr {
  const parts = path.split(".");
  let node: GmlExpr = g.self(parts[0]);
  for (let i = 1; i < parts.length; i++) {
    node = g.field(node, parts[i]);
  }
  return node;
}
