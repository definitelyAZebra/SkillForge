import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { printBlock } from "../codegen/gml-ast-printer";
import { astToGraph } from "../graph/ast-to-graph";
import { graphToAst } from "../graph/graph-to-ast";
import type { GmlBlock } from "../codegen/gml-ast";

const DATAMINE = join(
  __dirname,
  "../../../../stoneshard_datamine/output/0.9.4.16",
);

/**
 * Full roundtrip: AST JSON → Graph → AST → printBlock → compare to GML text.
 * This validates both graph conversions AND the printer in one shot.
 */
function roundTrip(entryName: string) {
  const astPath = join(DATAMINE, "AST", `${entryName}.json`);
  const gmlPath = join(DATAMINE, "CodeEntries", `${entryName}.gml`);

  const ast: GmlBlock = JSON.parse(readFileSync(astPath, "utf-8"));
  const expected = readFileSync(gmlPath, "utf-8")
    .replace(/\r\n/g, "\n")
    .replace(/^\ufeff/, "");

  // AST → Graph → AST
  const graph = astToGraph(ast.children);
  const reconstructed = graphToAst(graph);

  // Structural equality
  expect(reconstructed).toEqual(ast);

  // Printer roundtrip (ultimate validation)
  const actual = printBlock(reconstructed);
  expect(actual).toBe(expected);
}

describe("Graph roundtrip: AST → Graph → AST → GML", () => {
  // ── Passives (Other_16/17) — if/assign/call/binary/short_circuit ──
  it("baptism_of_fire Other_16", () => {
    roundTrip("gml_Object_o_pass_skill_baptism_of_fire_Other_16");
  });

  it("safe_distance Other_16", () => {
    roundTrip("gml_Object_o_pass_skill_safe_distance_Other_16");
  });

  it("excess_heat Other_16", () => {
    roundTrip("gml_Object_o_pass_skill_excess_heat_Other_16");
  });

  it("pyromania Other_16", () => {
    roundTrip("gml_Object_o_pass_skill_pyromania_Other_16");
  });

  it("fire_barrage Other_17", () => {
    roundTrip("gml_Object_o_skill_fire_barrage_Other_17");
  });

  // TODO: add more diverse fixtures (target/aoe/buff/birth/shell)
  // when AST export covers more code entries
});
