/** Expr — 6-node generic expression AST for skill formulas */

export type BinOp =
  | "+" | "-" | "*" | "/"
  | "==" | "!=" | "<" | ">" | "<=" | ">="
  | "&&" | "||";

export type UnOp = "-" | "!";

export type Expr =
  | { t: "lit"; v: number | string | boolean }
  | { t: "ref"; path: string }                   // owner.STR, stage, etc.
  | { t: "binop"; op: BinOp; l: Expr; r: Expr }
  | { t: "unop"; op: UnOp; e: Expr }
  | { t: "call"; fn: string; args: Expr[] }       // math_round, max, scr_*
  | { t: "cond"; test: Expr; then: Expr; else: Expr }
  | { t: "nearby_count"; range: Expr; filter?: NearbyFilter }
  | { t: "buff_count"; ref: string; target?: string }
  | { t: "equip_ratio"; slot: "main" | "off"; weaponType: string };

/** Filter for nearby_count expression */
export type NearbyFilter =
  | { kind: "has_buff"; ref: string }
  | { kind: "is_enemy" }
  | { kind: "all" };

// ── Constructors (convenience) ──────────────────────────────

export const lit = (v: number | string | boolean): Expr => ({ t: "lit", v });
export const ref = (path: string): Expr => ({ t: "ref", path });
export const binop = (op: BinOp, l: Expr, r: Expr): Expr => ({ t: "binop", op, l, r });
export const unop = (op: UnOp, e: Expr): Expr => ({ t: "unop", op, e });
export const call = (fn: string, ...args: Expr[]): Expr => ({ t: "call", fn, args });
export const cond = (test: Expr, then: Expr, els: Expr): Expr => ({ t: "cond", test, then, else: els });
export const buff_count = (ref: string, target?: string): Expr => ({ t: "buff_count", ref, target });
export const equip_ratio = (slot: "main" | "off", weaponType: string): Expr => ({ t: "equip_ratio", slot, weaponType });
