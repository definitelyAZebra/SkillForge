/**
 * AST → Canvas Graph converter.
 *
 * Walks a GmlStmt[] tree and produces a flat CanvasGraph:
 *   - Each GmlStmt becomes a statement node (ordered in block arrays).
 *   - Atom expressions are inlined in parent node data.
 *   - Complex expressions become separate nodes connected via data edges.
 */

import type { GmlStmt, GmlExpr } from "../codegen/gml-ast";
import type { CanvasNode, CanvasEdge, CanvasGraph } from "./types";
import { isAtomExpr, STMT_TYPES } from "./types";

/** Convert a handler body (list of statements) to a canvas graph. */
export function astToGraph(body: readonly GmlStmt[]): CanvasGraph {
  const b = new GraphBuilder();
  const root = b.convertBlock(body);
  return { nodes: b.nodes, edges: b.edges, root };
}

// ─── Internal builder ────────────────────────────────────────

class GraphBuilder {
  nodes: CanvasNode[] = [];
  edges: CanvasEdge[] = [];
  private nid = 0;
  private eid = 0;

  private newNodeId(): string {
    return `n${++this.nid}`;
  }
  private newEdgeId(): string {
    return `e${++this.eid}`;
  }

  /** Convert a block's children, returning ordered node IDs. */
  convertBlock(stmts: readonly GmlStmt[]): string[] {
    return stmts.map((s) => this.convertStmt(s));
  }

  /** Convert one statement, returning its node ID. */
  convertStmt(stmt: GmlStmt): string {
    if (STMT_TYPES.has(stmt.t)) {
      return this.convertKnownStmt(stmt);
    }
    // Expression used as statement
    return this.convertExpr(stmt as GmlExpr);
  }

  private convertKnownStmt(stmt: GmlStmt): string {
    const id = this.newNodeId();
    const data: Record<string, unknown> = {};

    switch (stmt.t) {
      case "block":
        data.childBlock = this.convertBlock(stmt.children);
        break;

      case "if":
        this.resolveExpr(id, "cond", stmt.cond, data);
        data.thenBlock = this.convertBlock(stmt.then.children);
        if (stmt.else) data.elseBlock = this.convertBlock(stmt.else.children);
        break;

      case "assign":
        if (stmt.local) data.local = true;
        this.resolveExpr(id, "lhs", stmt.lhs, data);
        this.resolveExpr(id, "rhs", stmt.rhs, data);
        break;

      case "compound":
        data.op = stmt.op;
        this.resolveExpr(id, "lhs", stmt.lhs, data);
        this.resolveExpr(id, "rhs", stmt.rhs, data);
        break;

      case "prefix":
        data.op = stmt.op;
        this.resolveExpr(id, "target", stmt.target, data);
        break;

      case "postfix":
        data.op = stmt.op;
        this.resolveExpr(id, "target", stmt.target, data);
        break;

      case "call":
        data.fn = stmt.fn;
        data.argCount = stmt.args.length;
        for (let i = 0; i < stmt.args.length; i++) {
          this.resolveExpr(id, `arg${i}`, stmt.args[i], data);
        }
        break;

      case "with":
        this.resolveExpr(id, "target", stmt.target, data);
        data.bodyBlock = this.convertBlock(stmt.body.children);
        break;

      case "for":
        if (stmt.init) data.initNode = this.convertStmt(stmt.init);
        if (stmt.cond) this.resolveExpr(id, "cond", stmt.cond, data);
        if (stmt.step) data.stepBlock = this.convertBlock(stmt.step.children);
        data.bodyBlock = this.convertBlock(stmt.body.children);
        break;

      case "while":
        this.resolveExpr(id, "cond", stmt.cond, data);
        data.bodyBlock = this.convertBlock(stmt.body.children);
        break;

      case "repeat":
        this.resolveExpr(id, "count", stmt.count, data);
        data.bodyBlock = this.convertBlock(stmt.body.children);
        break;

      case "do_until":
        this.resolveExpr(id, "cond", stmt.cond, data);
        data.bodyBlock = this.convertBlock(stmt.body.children);
        break;

      case "switch": {
        this.resolveExpr(id, "expr", stmt.expr, data);
        const cases: Record<string, unknown>[] = [];
        for (let ci = 0; ci < stmt.cases.length; ci++) {
          const c = stmt.cases[ci];
          const caseData: Record<string, unknown> = {};
          if (c.default) caseData.default = true;
          if (c.value) this.resolveExpr(id, `case${ci}Value`, c.value, data);
          caseData.bodyBlock = this.convertBlock(c.body);
          cases.push(caseData);
        }
        data.cases = cases;
        break;
      }

      case "exit":
        break;

      case "return":
        if (stmt.value) this.resolveExpr(id, "value", stmt.value, data);
        break;

      case "break":
        break;

      case "continue":
        break;

      case "var_decl":
        data.names = [...stmt.names];
        break;

      case "var_block":
        break;

      case "raw":
        data.code = stmt.code;
        break;
    }

    this.nodes.push({ id, type: stmt.t, position: { x: 0, y: 0 }, data });
    return id;
  }

  /**
   * Resolve an expression input: inline atoms into node data,
   * or create a separate expression node + data edge.
   */
  resolveExpr(
    targetId: string,
    port: string,
    expr: GmlExpr,
    data: Record<string, unknown>,
  ): void {
    if (isAtomExpr(expr)) {
      data[port] = expr;
    } else {
      const exprId = this.convertExpr(expr);
      this.edges.push({
        id: this.newEdgeId(),
        source: exprId,
        sourceHandle: "out",
        target: targetId,
        targetHandle: port,
      });
    }
  }

  /** Convert an expression to a node, returning its node ID. */
  convertExpr(expr: GmlExpr): string {
    const id = this.newNodeId();
    const data: Record<string, unknown> = {};
    if ("group" in expr && expr.group) data.group = true;

    switch (expr.t) {
      // ── Atoms (when they end up as standalone nodes) ──
      case "num":
        data.value = expr.value;
        break;
      case "str":
        data.value = expr.value;
        break;
      case "bool":
        data.value = expr.value;
        break;
      case "inst":
        data.inst = expr.inst;
        break;
      case "asset":
        data.name = expr.name;
        data.assetId = expr.id;
        data.assetType = expr.assetType;
        break;
      case "predefined":
      case "predefined_multi":
        data.name = expr.name;
        data.predefinedValue = expr.value;
        break;
      case "macro":
        data.name = expr.name;
        break;
      case "enum":
        data.enumName = expr.enum;
        data.enumValue = expr.value;
        data.raw = expr.raw;
        break;
      case "raw_expr":
        data.code = expr.code;
        break;

      // ── Complex var (chained access or array subscript) ──
      case "var": {
        data.name = expr.name;
        if (expr.scope) data.scope = expr.scope;
        if (expr.left) this.resolveExpr(id, "left", expr.left, data);
        if (expr.indices?.length) {
          data.indexCount = expr.indices.length;
          for (let i = 0; i < expr.indices.length; i++) {
            this.resolveExpr(id, `index${i}`, expr.indices[i], data);
          }
        }
        break;
      }

      // ── Binary / Unary / Call / etc. ──
      case "binary":
        data.op = expr.op;
        this.resolveExpr(id, "lhs", expr.lhs, data);
        this.resolveExpr(id, "rhs", expr.rhs, data);
        break;

      case "unary":
        data.op = expr.op;
        this.resolveExpr(id, "operand", expr.value, data);
        break;

      case "call":
        data.fn = expr.fn;
        data.argCount = expr.args.length;
        for (let i = 0; i < expr.args.length; i++) {
          this.resolveExpr(id, `arg${i}`, expr.args[i], data);
        }
        break;

      case "ternary":
        this.resolveExpr(id, "cond", expr.cond, data);
        this.resolveExpr(id, "then", expr.then, data);
        this.resolveExpr(id, "else", expr.else, data);
        break;

      case "short_circuit":
        data.op = expr.op;
        data.condCount = expr.conditions.length;
        for (let i = 0; i < expr.conditions.length; i++) {
          this.resolveExpr(id, `cond${i}`, expr.conditions[i], data);
        }
        break;

      case "nullish":
        this.resolveExpr(id, "lhs", expr.lhs, data);
        this.resolveExpr(id, "rhs", expr.rhs, data);
        break;

      case "array_init":
        data.elementCount = expr.elements.length;
        for (let i = 0; i < expr.elements.length; i++) {
          this.resolveExpr(id, `element${i}`, expr.elements[i], data);
        }
        break;

      case "fn_ref":
        data.name = expr.name;
        break;
    }

    this.nodes.push({ id, type: expr.t, position: { x: 0, y: 0 }, data });
    return id;
  }
}
