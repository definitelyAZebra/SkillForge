// GmlAst printer — converts GmlStmt/GmlExpr to GML source code string.
//
// This is a pure formatter with zero domain knowledge.
// The output should round-trip match the UnderAnalyzer decompiler text output,
// so we can validate: print(parsedJson) === datamineText.

import type {
  GmlStmt,
  GmlExpr,
  GmlBlock,
  GmlCall,
  GmlVar,
  GmlMacroCall,
} from "./gml-ast";
import { getMacroDef } from "$lib/macros/registry";

// ─── Public API ──────────────────────────────────────────────

/**
 * Print a top-level block (the root AST node from dump_ast.csx).
 * Returns the full GML source string with proper indentation.
 */
export function printBlock(block: GmlBlock): string {
  const lines: string[] = [];
  for (const child of block.children) {
    printStmt(child, 0, lines);
  }
  return lines.join("\n") + "\n";
}

/**
 * Print a single statement at the given indentation level.
 */
export function printStmtStr(stmt: GmlStmt, indent = 0): string {
  const lines: string[] = [];
  printStmt(stmt, indent, lines);
  return lines.join("\n");
}

/**
 * Print an expression to a string.
 */
export function printExprStr(expr: GmlExpr): string {
  return printExpr(expr);
}

// ─── Statement printer ──────────────────────────────────────

function printStmt(stmt: GmlStmt, indent: number, lines: string[]): void {
  const pad = "    ".repeat(indent);

  switch (stmt.t) {
    case "block":
      // Block as a standalone statement (rare — usually inside if/for/with)
      lines.push(`${pad}{`);
      for (const child of stmt.children) {
        printStmt(child, indent + 1, lines);
      }
      lines.push(`${pad}}`);
      break;

    case "if": {
      lines.push(`${pad}if (${printExpr(stmt.cond)})`);
      printBraced(stmt.then, indent, lines);
      if (stmt.else) {
        // Check for else-if chain
        if (
          stmt.else.children.length === 1 &&
          stmt.else.children[0].t === "if"
        ) {
          lines.push(`${pad}else`);
          printStmt(stmt.else.children[0], indent, lines);
        } else {
          lines.push(`${pad}else`);
          printBraced(stmt.else, indent, lines);
        }
      }
      break;
    }

    case "assign": {
      const local = stmt.local ? "var " : "";
      lines.push(
        `${pad}${local}${printExpr(stmt.lhs)} = ${printExpr(stmt.rhs)};`,
      );
      break;
    }

    case "compound":
      lines.push(
        `${pad}${printExpr(stmt.lhs)} ${stmt.op}= ${printExpr(stmt.rhs)};`,
      );
      break;

    case "prefix":
      lines.push(`${pad}${stmt.op}${printExpr(stmt.target)};`);
      break;

    case "postfix":
      lines.push(`${pad}${printExpr(stmt.target)}${stmt.op};`);
      break;

    case "call":
      lines.push(`${pad}${printCallExpr(stmt)};`);
      break;

    case "with":
      lines.push(`${pad}with (${printExpr(stmt.target)})`);
      printBraced(stmt.body, indent, lines);
      break;

    case "for": {
      const init = stmt.init ? printStmtInline(stmt.init) : "";
      const cond = stmt.cond ? printExpr(stmt.cond) : "";
      const step = stmt.step
        ? stmt.step.children.map((s) => printStmtInline(s)).join(", ")
        : "";
      lines.push(`${pad}for (${init}; ${cond}; ${step})`);
      printBraced(stmt.body, indent, lines);
      break;
    }

    case "while":
      lines.push(`${pad}while (${printExpr(stmt.cond)})`);
      printBraced(stmt.body, indent, lines);
      break;

    case "repeat":
      lines.push(`${pad}repeat (${printExpr(stmt.count)})`);
      printBraced(stmt.body, indent, lines);
      break;

    case "do_until":
      lines.push(`${pad}do`);
      printBraced(stmt.body, indent, lines);
      lines[lines.length - 1] += ` until (${printExpr(stmt.cond)});`;
      break;

    case "switch": {
      lines.push(`${pad}switch (${printExpr(stmt.expr)})`);
      lines.push(`${pad}{`);
      for (const c of stmt.cases) {
        if (c.default) {
          lines.push(`${pad}    default:`);
        } else if (c.value) {
          lines.push(`${pad}    case ${printExpr(c.value)}:`);
        }
        for (const s of c.body) {
          printStmt(s, indent + 2, lines);
        }
      }
      lines.push(`${pad}}`);
      break;
    }

    case "exit":
      lines.push(`${pad}exit;`);
      break;

    case "return":
      if (stmt.value) {
        lines.push(`${pad}return ${printExpr(stmt.value)};`);
      } else {
        lines.push(`${pad}return;`);
      }
      break;

    case "break":
      lines.push(`${pad}break;`);
      break;

    case "continue":
      lines.push(`${pad}continue;`);
      break;

    case "var_decl":
      lines.push(`${pad}var ${stmt.names.join(", ")};`);
      break;

    case "var_block":
      // BlockLocalVarDeclNode — usually already handled by assign with local flag
      break;

    case "macro_call": {
      // Expand macro_call via registry, then print the expanded stmts
      const mc = stmt as GmlMacroCall;
      const def = getMacroDef(mc.macro);
      if (def) {
        const expanded = def.expand(mc.args as Record<string, any>, mc.children as GmlStmt[] | undefined);
        for (const s of expanded) {
          printStmt(s, indent, lines);
        }
      } else {
        lines.push(`${pad}// unknown macro: ${mc.macro}`);
      }
      break;
    }

    case "raw":
      // Raw GML pass-through: each line gets indented
      for (const line of stmt.code.split("\n")) {
        lines.push(`${pad}${line}`);
      }
      break;

    default:
      // Expression used as statement
      lines.push(`${pad}${printExpr(stmt)};`);
      break;
  }
}

/**
 * Print a braced block: "{\n  ...\n}"
 */
function printBraced(
  block: GmlBlock,
  indent: number,
  lines: string[],
): void {
  const pad = "    ".repeat(indent);
  lines.push(`${pad}{`);
  for (const child of block.children) {
    printStmt(child, indent + 1, lines);
  }
  lines.push(`${pad}}`);
}

/**
 * Print a statement inline (for for-loop init/step).
 * Returns without trailing semicolon.
 */
function printStmtInline(stmt: GmlStmt): string {
  switch (stmt.t) {
    case "assign": {
      const local = stmt.local ? "var " : "";
      return `${local}${printExpr(stmt.lhs)} = ${printExpr(stmt.rhs)}`;
    }
    case "compound":
      return `${printExpr(stmt.lhs)} ${stmt.op}= ${printExpr(stmt.rhs)}`;
    case "prefix":
      return `${stmt.op}${printExpr(stmt.target)}`;
    case "postfix":
      return `${printExpr(stmt.target)}${stmt.op}`;
    case "call":
      return printCallExpr(stmt);
    default:
      return `/* ${stmt.t} */`;
  }
}

// ─── Expression printer ─────────────────────────────────────

function printExpr(expr: GmlExpr): string {
  const inner = printExprInner(expr);
  if ("group" in expr && expr.group) {
    return `(${inner})`;
  }
  return inner;
}

function printExprInner(expr: GmlExpr): string {
  switch (expr.t) {
    case "num":
      return formatNumber(expr.value);
    case "str":
      return `"${escapeGmlString(expr.value)}"`;
    case "bool":
      return expr.value ? "true" : "false";
    case "var":
      return printVarExpr(expr);
    case "inst":
      return expr.inst;
    case "binary":
      return `${printExpr(expr.lhs)} ${expr.op} ${printExpr(expr.rhs)}`;
    case "unary":
      // Negate and not are prefix with no space
      return `${expr.op}${printExpr(expr.value)}`;
    case "call":
      return printCallExpr(expr);
    case "ternary":
      return `${printExpr(expr.cond)} ? ${printExpr(expr.then)} : ${printExpr(expr.else)}`;
    case "short_circuit":
      return expr.conditions.map((c) => printExpr(c)).join(` ${expr.op} `);
    case "asset":
      return expr.name;
    case "nullish":
      return `${printExpr(expr.lhs)} ?? ${printExpr(expr.rhs)}`;
    case "predefined":
    case "predefined_multi":
      return expr.name;
    case "macro":
      return expr.name;
    case "enum":
      return `${expr.enum}.${expr.value}`;
    case "array_init":
      return `[${expr.elements.map((e) => printExpr(e)).join(", ")}]`;
    case "fn_ref":
      return expr.name;
    case "raw_expr":
      return expr.code;
    case "hole":
      return "/* ??? */";
    default: {
      const _: never = expr;
      return `/* unknown: ${(expr as { t: string }).t} */`;
    }
  }
}

function printVarExpr(v: GmlVar): string {
  let result = "";

  // Scope prefix
  if (v.left) {
    result = `${printExpr(v.left)}.`;
  } else if (v.scope === "other") {
    result = "other.";
  } else if (v.scope === "global") {
    result = "global.";
  } else if (v.scope && v.scope !== "local") {
    // Object scope (e.g., "o_player.")
    result = `${v.scope}.`;
  }
  // "local" and implicit self have no prefix

  result += v.name;

  // Array indices
  if (v.indices && v.indices.length > 0) {
    if (v.indices.length === 1) {
      result += `[${printExpr(v.indices[0])}]`;
    } else {
      result += `[${v.indices.map((i) => printExpr(i)).join(", ")}]`;
    }
  }

  return result;
}

function printCallExpr(call: GmlCall): string {
  const args = call.args.map((a) => printExpr(a)).join(", ");
  // Strip the gml_Script_ prefix that the decompiler adds
  const fn = call.fn.startsWith("gml_Script_")
    ? call.fn.slice("gml_Script_".length)
    : call.fn;
  return `${fn}(${args})`;
}

// ─── Helpers ────────────────────────────────────────────────

function formatNumber(n: number): string {
  if (Number.isInteger(n)) {
    return n.toString();
  }
  // Match decompiler's "R" format: minimal representation
  return n.toString();
}

function escapeGmlString(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");
}
