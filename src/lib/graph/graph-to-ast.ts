/**
 * Canvas Graph → AST converter.
 *
 * Reconstructs GmlStmt[] from a CanvasGraph:
 *   - Block ordering from root / sub-block arrays in node data.
 *   - Expression inputs from data edges or inline atom values.
 */

import type {
  GmlStmt,
  GmlExpr,
  GmlBlock,
  BinaryOp,
  UnaryOp,
} from "../codegen/gml-ast";
import type { CanvasNode, CanvasEdge, CanvasGraph } from "./types";
import { STMT_TYPES } from "./types";

/** Convert a canvas graph back to a top-level GmlBlock. */
export function graphToAst(graph: CanvasGraph): GmlBlock {
  const ctx = new GraphReader(graph);
  return { t: "block", children: ctx.readBlock(graph.root) };
}

// ─── Internal reader ─────────────────────────────────────────

class GraphReader {
  private nodeMap: Map<string, CanvasNode>;
  /** Map: targetNodeId → Map<portName, edge> */
  private edgesByTarget: Map<string, Map<string, CanvasEdge>>;

  constructor(graph: CanvasGraph) {
    this.nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
    this.edgesByTarget = new Map();
    for (const edge of graph.edges) {
      let ports = this.edgesByTarget.get(edge.target);
      if (!ports) {
        ports = new Map();
        this.edgesByTarget.set(edge.target, ports);
      }
      ports.set(edge.targetHandle, edge);
    }
  }

  /** Convert an ordered list of node IDs to GmlStmt[]. */
  readBlock(ids: readonly string[]): GmlStmt[] {
    return ids.map((id) => this.readStmt(this.nodeMap.get(id)!));
  }

  /**
   * Read a data-in port value.
   * Checks for an incoming edge first; falls back to inline value in data.
   */
  private readExprPort(
    nodeId: string,
    port: string,
    data: Record<string, unknown>,
  ): GmlExpr {
    const edge = this.edgesByTarget.get(nodeId)?.get(port);
    if (edge) {
      return this.readExpr(this.nodeMap.get(edge.source)!);
    }
    return data[port] as GmlExpr;
  }

  /** Check if a port has a value (edge or inline). */
  private hasPort(
    nodeId: string,
    port: string,
    data: Record<string, unknown>,
  ): boolean {
    return (
      !!this.edgesByTarget.get(nodeId)?.has(port) || data[port] !== undefined
    );
  }

  // ── Statement reconstruction ──

  private readStmt(node: CanvasNode): GmlStmt {
    if (!STMT_TYPES.has(node.type)) {
      // Expression used as statement
      return this.readExpr(node);
    }

    const d = node.data;

    switch (node.type) {
      case "block":
        return {
          t: "block",
          children: this.readBlock(d.childBlock as string[]),
        };

      case "if": {
        const result: Record<string, unknown> = {
          t: "if",
          cond: this.readExprPort(node.id, "cond", d),
          then: {
            t: "block",
            children: this.readBlock(d.thenBlock as string[]),
          },
        };
        if (d.elseBlock) {
          result.else = {
            t: "block",
            children: this.readBlock(d.elseBlock as string[]),
          };
        }
        return result as unknown as GmlStmt;
      }

      case "assign": {
        const result: Record<string, unknown> = {
          t: "assign",
          lhs: this.readExprPort(node.id, "lhs", d),
          rhs: this.readExprPort(node.id, "rhs", d),
        };
        if (d.local) result.local = true;
        return result as unknown as GmlStmt;
      }

      case "compound":
        return {
          t: "compound",
          op: d.op as "+" | "-" | "*" | "/" | "%" | "&" | "|" | "^",
          lhs: this.readExprPort(node.id, "lhs", d),
          rhs: this.readExprPort(node.id, "rhs", d),
        };

      case "prefix":
        return {
          t: "prefix",
          op: d.op as "++" | "--",
          target: this.readExprPort(node.id, "target", d),
        };

      case "postfix":
        return {
          t: "postfix",
          op: d.op as "++" | "--",
          target: this.readExprPort(node.id, "target", d),
        };

      case "call": {
        const argCount = d.argCount as number;
        const args: GmlExpr[] = [];
        for (let i = 0; i < argCount; i++) {
          args.push(this.readExprPort(node.id, `arg${i}`, d));
        }
        return { t: "call", fn: d.fn as string, args };
      }

      case "with":
        return {
          t: "with",
          target: this.readExprPort(node.id, "target", d),
          body: {
            t: "block",
            children: this.readBlock(d.bodyBlock as string[]),
          },
        };

      case "for": {
        const result: Record<string, unknown> = {
          t: "for",
          body: {
            t: "block",
            children: this.readBlock(d.bodyBlock as string[]),
          },
        };
        if (d.initNode) {
          result.init = this.readStmt(
            this.nodeMap.get(d.initNode as string)!,
          );
        }
        if (this.hasPort(node.id, "cond", d)) {
          result.cond = this.readExprPort(node.id, "cond", d);
        }
        if (d.stepBlock) {
          result.step = {
            t: "block",
            children: this.readBlock(d.stepBlock as string[]),
          };
        }
        return result as unknown as GmlStmt;
      }

      case "while":
        return {
          t: "while",
          cond: this.readExprPort(node.id, "cond", d),
          body: {
            t: "block",
            children: this.readBlock(d.bodyBlock as string[]),
          },
        };

      case "repeat":
        return {
          t: "repeat",
          count: this.readExprPort(node.id, "count", d),
          body: {
            t: "block",
            children: this.readBlock(d.bodyBlock as string[]),
          },
        };

      case "do_until":
        return {
          t: "do_until",
          cond: this.readExprPort(node.id, "cond", d),
          body: {
            t: "block",
            children: this.readBlock(d.bodyBlock as string[]),
          },
        };

      case "switch": {
        const switchExpr = this.readExprPort(node.id, "expr", d);
        const caseDefs = d.cases as Record<string, unknown>[];
        const cases = caseDefs.map((c, ci) => {
          const sc: Record<string, unknown> = {
            body: this.readBlock(c.bodyBlock as string[]),
          };
          if (c.default) sc.default = true;
          if (!c.default) {
            sc.value = this.readExprPort(node.id, `case${ci}Value`, d);
          }
          return sc;
        });
        return { t: "switch", expr: switchExpr, cases } as unknown as GmlStmt;
      }

      case "exit":
        return { t: "exit" };

      case "return": {
        const result: Record<string, unknown> = { t: "return" };
        if (this.hasPort(node.id, "value", d)) {
          result.value = this.readExprPort(node.id, "value", d);
        }
        return result as unknown as GmlStmt;
      }

      case "break":
        return { t: "break" };

      case "continue":
        return { t: "continue" };

      case "var_decl":
        return { t: "var_decl", names: d.names as string[] };

      case "var_block":
        return { t: "var_block" };

      case "raw":
        return { t: "raw", code: d.code as string };

      default:
        throw new Error(`Unknown statement node type: ${node.type}`);
    }
  }

  // ── Expression reconstruction ──

  private readExpr(node: CanvasNode): GmlExpr {
    const d = node.data;

    switch (node.type) {
      case "num":
        return maybeGroup({ t: "num", value: d.value as number }, d);
      case "str":
        return maybeGroup({ t: "str", value: d.value as string }, d);
      case "bool":
        return maybeGroup({ t: "bool", value: d.value as boolean }, d);

      case "var": {
        const result: Record<string, unknown> = {
          t: "var",
          name: d.name as string,
        };
        if (d.scope) result.scope = d.scope;
        if (this.hasPort(node.id, "left", d)) {
          result.left = this.readExprPort(node.id, "left", d);
        }
        if (d.indexCount) {
          const indices: GmlExpr[] = [];
          for (let i = 0; i < (d.indexCount as number); i++) {
            indices.push(this.readExprPort(node.id, `index${i}`, d));
          }
          result.indices = indices;
        }
        if (d.group) result.group = true;
        return result as unknown as GmlExpr;
      }

      case "inst":
        return maybeGroup({ t: "inst", inst: d.inst as string }, d);

      case "binary":
        return maybeGroup(
          {
            t: "binary",
            op: d.op as BinaryOp,
            lhs: this.readExprPort(node.id, "lhs", d),
            rhs: this.readExprPort(node.id, "rhs", d),
          },
          d,
        );

      case "unary":
        return maybeGroup(
          {
            t: "unary",
            op: d.op as UnaryOp,
            value: this.readExprPort(node.id, "operand", d),
          },
          d,
        );

      case "call": {
        const argCount = d.argCount as number;
        const args: GmlExpr[] = [];
        for (let i = 0; i < argCount; i++) {
          args.push(this.readExprPort(node.id, `arg${i}`, d));
        }
        return maybeGroup({ t: "call", fn: d.fn as string, args }, d);
      }

      case "ternary":
        return maybeGroup(
          {
            t: "ternary",
            cond: this.readExprPort(node.id, "cond", d),
            then: this.readExprPort(node.id, "then", d),
            else: this.readExprPort(node.id, "else", d),
          },
          d,
        );

      case "short_circuit": {
        const conditions: GmlExpr[] = [];
        for (let i = 0; i < (d.condCount as number); i++) {
          conditions.push(this.readExprPort(node.id, `cond${i}`, d));
        }
        return maybeGroup(
          {
            t: "short_circuit",
            op: d.op as "&&" | "||",
            conditions,
          },
          d,
        );
      }

      case "nullish":
        return maybeGroup(
          {
            t: "nullish",
            lhs: this.readExprPort(node.id, "lhs", d),
            rhs: this.readExprPort(node.id, "rhs", d),
          },
          d,
        );

      case "asset":
        return maybeGroup(
          {
            t: "asset",
            name: d.name as string,
            id: d.assetId as number,
            assetType: d.assetType as string,
          },
          d,
        );

      case "predefined":
        return maybeGroup(
          {
            t: "predefined",
            name: d.name as string,
            value: d.predefinedValue as number,
          },
          d,
        );

      case "predefined_multi":
        return maybeGroup(
          {
            t: "predefined_multi",
            name: d.name as string,
            value: d.predefinedValue as number,
          },
          d,
        );

      case "macro":
        return maybeGroup({ t: "macro", name: d.name as string }, d);

      case "enum":
        return maybeGroup(
          {
            t: "enum",
            enum: d.enumName as string,
            value: d.enumValue as string,
            raw: d.raw as number,
          },
          d,
        );

      case "array_init": {
        const elements: GmlExpr[] = [];
        for (let i = 0; i < (d.elementCount as number); i++) {
          elements.push(this.readExprPort(node.id, `element${i}`, d));
        }
        return maybeGroup({ t: "array_init", elements }, d);
      }

      case "raw_expr":
        return maybeGroup({ t: "raw_expr", code: d.code as string }, d);

      case "fn_ref":
        return maybeGroup({ t: "fn_ref", name: d.name as string }, d);

      default:
        throw new Error(`Unknown expression node type: ${node.type}`);
    }
  }
}

// ── Helpers ──

/** Add group flag if present in node data. */
function maybeGroup(
  expr: Record<string, unknown>,
  data: Record<string, unknown>,
): GmlExpr {
  if (data.group) (expr as Record<string, unknown>).group = true;
  return expr as unknown as GmlExpr;
}
