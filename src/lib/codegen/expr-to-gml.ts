/** Expr → GML source code serializer */

import type { Expr } from "../schema";

const PRECEDENCE: Record<string, number> = {
  "||": 1, "&&": 2,
  "==": 3, "!=": 3, "<": 3, ">": 3, "<=": 3, ">=": 3,
  "+": 4, "-": 4,
  "*": 5, "/": 5,
};

function prec(op: string): number {
  return PRECEDENCE[op] ?? 0;
}

export function exprToGml(expr: Expr): string {
  switch (expr.t) {
    case "lit":
      if (typeof expr.v === "string") return JSON.stringify(expr.v);
      if (typeof expr.v === "boolean") return expr.v ? "true" : "false";
      return numberToGml(expr.v);

    case "ref":
      return expr.path;

    case "binop": {
      const l = maybeWrap(expr.l, expr.op, "left");
      const r = maybeWrap(expr.r, expr.op, "right");
      return `${l} ${expr.op} ${r}`;
    }

    case "unop":
      return `${expr.op}${exprToGml(expr.e)}`;

    case "call":
      return `${expr.fn}(${expr.args.map(exprToGml).join(", ")})`;

    case "cond":
      return `(${exprToGml(expr.test)} ? ${exprToGml(expr.then)} : ${exprToGml(expr.else)})`;

    case "nearby_count":
      // Emits as player-perspective call; for NPC context use scr_enemy_count_around
      return `scr_enemy_count_player(${exprToGml(expr.range)})`;

    case "buff_count":
      return `scr_instance_in_list(${expr.ref}, ${expr.target ?? "target"}.buffs, false)`;

    case "equip_ratio":
      throw new Error("equip_ratio Expr must be used as the value of a 'let' block, not in a standalone expression context");
  }
}

function numberToGml(n: number): string {
  // GML prints integers without decimal, floats with
  return Number.isInteger(n) ? n.toString() : n.toString();
}

function maybeWrap(child: Expr, parentOp: string, side: "left" | "right"): string {
  const inner = exprToGml(child);
  if (child.t !== "binop") return inner;
  const childPrec = prec(child.op);
  const parentPrec = prec(parentOp);
  // Wrap if child has lower precedence, or equal precedence on right side (left-associative)
  if (childPrec < parentPrec || (childPrec === parentPrec && side === "right")) {
    return `(${inner})`;
  }
  return inner;
}
