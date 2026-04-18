import { describe, it } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { astToGraph } from "../graph/ast-to-graph";
import type { GmlBlock } from "../codegen/gml-ast";

const AST_DIR = join(
  __dirname,
  "../../../../stoneshard_datamine/output/0.9.4.16/AST",
);

interface Stats {
  entry: string;
  nodes: number;
  edges: number;
  stmtNodes: number;
  exprNodes: number;
}

const STMT_TYPES = new Set([
  "block",
  "if",
  "assign",
  "compound",
  "prefix",
  "postfix",
  "call",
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

function getStats(entryName: string): Stats {
  const astPath = join(AST_DIR, `${entryName}.json`);
  const ast: GmlBlock = JSON.parse(readFileSync(astPath, "utf-8"));
  const graph = astToGraph(ast.children);

  const stmtNodes = graph.nodes.filter((n) => STMT_TYPES.has(n.type)).length;
  const exprNodes = graph.nodes.length - stmtNodes;

  return {
    entry: entryName.replace("gml_Object_", ""),
    nodes: graph.nodes.length,
    edges: graph.edges.length,
    stmtNodes,
    exprNodes,
  };
}

describe("Graph complexity stats", () => {
  it("prints node/edge counts for all sword+fire fixtures", () => {
    const files = readdirSync(AST_DIR)
      .filter((f) => f.endsWith(".json"))
      .sort();

    const allStats: Stats[] = files.map((f) =>
      getStats(f.replace(".json", "")),
    );

    // Sort by total nodes descending
    allStats.sort((a, b) => b.nodes - a.nodes);

    // Print table
    console.log("\n=== Graph Complexity Stats ===\n");
    console.log(
      `${"Entry".padEnd(52)} ${"Nodes".padStart(6)} ${"Edges".padStart(6)} ${"Stmt".padStart(6)} ${"Expr".padStart(6)}`,
    );
    console.log("-".repeat(80));

    let totalNodes = 0;
    let totalEdges = 0;
    for (const s of allStats) {
      totalNodes += s.nodes;
      totalEdges += s.edges;
      console.log(
        `${s.entry.padEnd(52)} ${String(s.nodes).padStart(6)} ${String(s.edges).padStart(6)} ${String(s.stmtNodes).padStart(6)} ${String(s.exprNodes).padStart(6)}`,
      );
    }

    console.log("-".repeat(80));
    console.log(
      `${"TOTAL".padEnd(52)} ${String(totalNodes).padStart(6)} ${String(totalEdges).padStart(6)}`,
    );
    console.log(`\nFiles: ${allStats.length}`);
  });
});
