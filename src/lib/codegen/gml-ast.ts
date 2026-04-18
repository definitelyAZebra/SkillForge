// GmlAst — TypeScript types for the GML AST JSON exported by dump_ast.csx.
//
// This is a discriminated union on the "t" field, mirroring the UnderAnalyzer
// decompiler AST. Used for:
//   1. Structural equality testing (compare verb output vs datamine AST)
//   2. IR layer between DSL verbs and GML string output
//   3. Trivial printer (GmlStmt → string)

// ═══════════════════════════════════════════════════════════════
// Statements
// ═══════════════════════════════════════════════════════════════

export type GmlStmt =
  | GmlBlock
  | GmlIf
  | GmlAssign
  | GmlCompound
  | GmlPrefix
  | GmlPostfix
  | GmlCall
  | GmlWith
  | GmlFor
  | GmlWhile
  | GmlRepeat
  | GmlDoUntil
  | GmlSwitch
  | GmlExit
  | GmlReturn
  | GmlBreak
  | GmlContinue
  | GmlVarDecl
  | GmlVarBlock
  | GmlRaw
  | GmlMacroCall
  // An expression used as a statement (e.g., bare function call)
  | GmlExpr;

export interface GmlBlock {
  readonly t: "block";
  readonly children: readonly GmlStmt[];
}

export interface GmlIf {
  readonly t: "if";
  readonly cond: GmlExpr;
  readonly then: GmlBlock;
  readonly else?: GmlBlock;
}

export interface GmlAssign {
  readonly t: "assign";
  readonly lhs: GmlExpr;
  readonly rhs: GmlExpr;
  readonly local?: true;
}

export interface GmlCompound {
  readonly t: "compound";
  readonly op: "+" | "-" | "*" | "/" | "%" | "&" | "|" | "^";
  readonly lhs: GmlExpr;
  readonly rhs: GmlExpr;
}

export interface GmlPrefix {
  readonly t: "prefix";
  readonly op: "++" | "--";
  readonly target: GmlExpr;
}

export interface GmlPostfix {
  readonly t: "postfix";
  readonly op: "++" | "--";
  readonly target: GmlExpr;
}

export interface GmlCall {
  readonly t: "call";
  readonly fn: string;
  readonly args: readonly GmlExpr[];
}

export interface GmlWith {
  readonly t: "with";
  readonly target: GmlExpr;
  readonly body: GmlBlock;
}

export interface GmlFor {
  readonly t: "for";
  readonly init?: GmlStmt;
  readonly cond?: GmlExpr;
  readonly step?: GmlBlock;
  readonly body: GmlBlock;
}

export interface GmlWhile {
  readonly t: "while";
  readonly cond: GmlExpr;
  readonly body: GmlBlock;
}

export interface GmlRepeat {
  readonly t: "repeat";
  readonly count: GmlExpr;
  readonly body: GmlBlock;
}

export interface GmlDoUntil {
  readonly t: "do_until";
  readonly cond: GmlExpr;
  readonly body: GmlBlock;
}

export interface GmlSwitchCase {
  readonly value?: GmlExpr;
  readonly default?: true;
  readonly body: readonly GmlStmt[];
}

export interface GmlSwitch {
  readonly t: "switch";
  readonly expr: GmlExpr;
  readonly cases: readonly GmlSwitchCase[];
}

export interface GmlExit {
  readonly t: "exit";
}

export interface GmlReturn {
  readonly t: "return";
  readonly value?: GmlExpr;
}

export interface GmlBreak {
  readonly t: "break";
}

export interface GmlContinue {
  readonly t: "continue";
}

export interface GmlVarDecl {
  readonly t: "var_decl";
  readonly names: readonly string[];
}

export interface GmlVarBlock {
  readonly t: "var_block";
}

/**
 * Macro call — a semantic building block that expands into raw GML AST at codegen time.
 * This is the primary editing unit in the block-view editor.
 * Users see localized labels + form fields, not raw GML.
 */
export interface GmlMacroCall {
  readonly t: "macro_call";
  /** Macro id from the registry (e.g. "guardBothExist", "meleeAttackBlock"). */
  readonly macro: string;
  /** Macro parameters as key-value pairs. Values are typed per the macro's param schema. */
  readonly args: Readonly<Record<string, unknown>>;
  /** Child statements for container macros (e.g. guardBothExist wraps a body). */
  readonly children?: readonly GmlStmt[];
}

// ═══════════════════════════════════════════════════════════════
// Expressions
// ═══════════════════════════════════════════════════════════════

export type GmlExpr =
  | GmlHole
  | GmlNum
  | GmlStr
  | GmlBool
  | GmlVar
  | GmlInst
  | GmlBinary
  | GmlUnary
  | GmlCall
  | GmlTernary
  | GmlShortCircuit
  | GmlAsset
  | GmlNullish
  | GmlPredefined
  | GmlPredefinedMulti
  | GmlMacro
  | GmlEnum
  | GmlArrayInit
  | GmlFnRef
  | GmlRawExpr;

/** Structural hole — unfilled expression slot. */
export interface GmlHole {
  readonly t: "hole";
}

export interface GmlNum {
  readonly t: "num";
  readonly value: number;
  readonly group?: true;
}

export interface GmlStr {
  readonly t: "str";
  readonly value: string;
  readonly group?: true;
}

export interface GmlBool {
  readonly t: "bool";
  readonly value: boolean;
  readonly group?: true;
}

export interface GmlVar {
  readonly t: "var";
  readonly name: string;
  readonly scope?: string; // "other" | "global" | "local" | object name
  readonly left?: GmlExpr; // chained access: target.field
  readonly indices?: readonly GmlExpr[]; // array subscripts
  readonly group?: true;
}

export interface GmlInst {
  readonly t: "inst";
  readonly inst: "self" | "other" | "all" | "noone" | "global" | string;
  readonly group?: true;
}

export type BinaryOp =
  | "+"
  | "-"
  | "*"
  | "/"
  | "div"
  | "%"
  | "&"
  | "|"
  | "^"
  | "<<"
  | ">>"
  | "<"
  | "<="
  | "=="
  | "!="
  | ">="
  | ">";

export interface GmlBinary {
  readonly t: "binary";
  readonly op: BinaryOp;
  readonly lhs: GmlExpr;
  readonly rhs: GmlExpr;
  readonly group?: true;
}

export type UnaryOp = "-" | "!" | "~";

export interface GmlUnary {
  readonly t: "unary";
  readonly op: UnaryOp;
  readonly value: GmlExpr;
  readonly group?: true;
}

export interface GmlTernary {
  readonly t: "ternary";
  readonly cond: GmlExpr;
  readonly then: GmlExpr;
  readonly else: GmlExpr;
  readonly group?: true;
}

export interface GmlShortCircuit {
  readonly t: "short_circuit";
  readonly op: "&&" | "||";
  readonly conditions: readonly GmlExpr[];
  readonly group?: true;
}

export interface GmlAsset {
  readonly t: "asset";
  readonly name: string;
  readonly id: number;
  readonly assetType: string;
  readonly group?: true;
}

export interface GmlNullish {
  readonly t: "nullish";
  readonly lhs: GmlExpr;
  readonly rhs: GmlExpr;
  readonly group?: true;
}

export interface GmlPredefined {
  readonly t: "predefined";
  readonly name: string;
  readonly value: number;
  readonly group?: true;
}

export interface GmlPredefinedMulti {
  readonly t: "predefined_multi";
  readonly name: string;
  readonly value: number;
  readonly group?: true;
}

export interface GmlMacro {
  readonly t: "macro";
  readonly name: string;
  readonly group?: true;
}

export interface GmlEnum {
  readonly t: "enum";
  readonly enum: string;
  readonly value: string;
  readonly raw: number;
  readonly group?: true;
}

export interface GmlArrayInit {
  readonly t: "array_init";
  readonly elements: readonly GmlExpr[];
  readonly group?: true;
}

export interface GmlFnRef {
  readonly t: "fn_ref";
  readonly name: string;
  readonly group?: true;
}

/** Raw GML expression string pass-through (escape hatch) */
export interface GmlRawExpr {
  readonly t: "raw_expr";
  readonly code: string;
  readonly group?: true;
}

// ═══════════════════════════════════════════════════════════════
// Builder helpers — terse constructors for building AST in verbs
// ═══════════════════════════════════════════════════════════════

export const HOLE: GmlHole = { t: "hole" } as const;

export const g = {
  hole: (): GmlHole => HOLE,
  block: (children: GmlStmt[]): GmlBlock => ({ t: "block", children }),

  // Literals
  num: (value: number): GmlNum => ({ t: "num", value }),
  str: (value: string): GmlStr => ({ t: "str", value }),
  bool: (value: boolean): GmlBool => ({ t: "bool", value }),

  // Variables
  self: (name: string): GmlVar => ({ t: "var", name }),
  local: (name: string): GmlVar => ({ t: "var", name, scope: "local" }),
  other: (name: string): GmlVar => ({ t: "var", name, scope: "other" }),
  global: (name: string): GmlVar => ({ t: "var", name, scope: "global" }),
  field: (left: GmlExpr, name: string): GmlVar => ({ t: "var", name, left }),

  // Statements
  assign: (lhs: GmlExpr, rhs: GmlExpr, local?: true): GmlAssign => ({
    t: "assign",
    lhs,
    rhs,
    ...(local ? { local } : {}),
  }),
  compound: (
    op: GmlCompound["op"],
    lhs: GmlExpr,
    rhs: GmlExpr,
  ): GmlCompound => ({ t: "compound", op, lhs, rhs }),
  postfix: (op: "++" | "--", target: GmlExpr): GmlPostfix => ({
    t: "postfix",
    op,
    target,
  }),
  prefix: (op: "++" | "--", target: GmlExpr): GmlPrefix => ({
    t: "prefix",
    op,
    target,
  }),

  call: (fn: string, ...args: GmlExpr[]): GmlCall => ({
    t: "call",
    fn,
    args,
  }),

  if_: (
    cond: GmlExpr,
    then: GmlBlock,
    else_?: GmlBlock,
  ): GmlIf => ({
    t: "if",
    cond,
    then,
    ...(else_ ? { else: else_ } : {}),
  }),

  with_: (target: GmlExpr, body: GmlBlock): GmlWith => ({
    t: "with",
    target,
    body,
  }),

  for_: (
    init: GmlStmt | undefined,
    cond: GmlExpr | undefined,
    step: GmlBlock | undefined,
    body: GmlBlock,
  ): GmlFor => ({
    t: "for",
    ...(init ? { init } : {}),
    ...(cond ? { cond } : {}),
    ...(step ? { step } : {}),
    body,
  }),

  exit: (): GmlExit => ({ t: "exit" }),
  return_: (value?: GmlExpr): GmlReturn => ({
    t: "return",
    ...(value ? { value } : {}),
  }),
  break_: (): GmlBreak => ({ t: "break" }),
  continue_: (): GmlContinue => ({ t: "continue" }),

  varDecl: (...names: string[]): GmlVarDecl => ({ t: "var_decl", names }),

  // Expressions
  binary: (op: BinaryOp, lhs: GmlExpr, rhs: GmlExpr): GmlBinary => ({
    t: "binary",
    op,
    lhs,
    rhs,
  }),
  unary: (op: UnaryOp, value: GmlExpr): GmlUnary => ({
    t: "unary",
    op,
    value,
  }),
  ternary: (
    cond: GmlExpr,
    then: GmlExpr,
    else_: GmlExpr,
  ): GmlTernary => ({
    t: "ternary",
    cond,
    then,
    else: else_,
  }),
  and: (...conditions: GmlExpr[]): GmlShortCircuit => ({
    t: "short_circuit",
    op: "&&",
    conditions,
  }),
  or: (...conditions: GmlExpr[]): GmlShortCircuit => ({
    t: "short_circuit",
    op: "||",
    conditions,
  }),
  asset: (name: string, id: number, assetType: string): GmlAsset => ({
    t: "asset",
    name,
    id,
    assetType,
  }),
  macro: (name: string): GmlMacro => ({ t: "macro", name }),
  raw: (code: string): GmlRaw => ({ t: "raw", code }),
  rawExpr: (code: string): GmlRawExpr => ({ t: "raw_expr", code }),
} as const;
