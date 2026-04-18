/**
 * Round-trip test: seed entity → assembleEvent → print → compare with original GML.
 *
 * Validates that:
 *   strip(originalAST) → canvasBody
 *   assembleEvent(ctx, canvasBody) → reassembledAST
 *   print(reassembledAST) ≈ print(originalAST)
 *
 * For handlers with no boilerplate: exact match expected.
 * For handlers with boilerplate: structural equivalence (may differ in guard style).
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { printBlock, printStmtStr } from "../codegen/gml-ast-printer";
import { assembleEvent } from "../codegen/assemble-event";
import type { GmlBlock, GmlStmt } from "../codegen/gml-ast";
import type { AssembleContext } from "../codegen/assemble-event";
import { loadResolveMaps } from "../import/resolve";
import { resolveBodyRefs } from "../import/resolve-refs";

const FIXTURE_DIR = join(__dirname, "../data/fixtures");
const SEED_PATH = join(__dirname, "../data/seed-project.json");
const META_DIR = join(__dirname, "../../../../stoneshard_datamine/output/0.9.4.16/meta");

const maps = loadResolveMaps(META_DIR);

/** Load fixture and resolve numeric refs to symbolic names (matches seed format) */
function loadResolvedFixture(filename: string): GmlBlock {
  const raw: GmlBlock = JSON.parse(readFileSync(join(FIXTURE_DIR, filename), "utf-8"));
  return { ...raw, children: resolveBodyRefs(raw.children, maps) } as GmlBlock;
}

interface SeedEntity {
  kind: string;
  objectName: string;
  parent: string;
  meta?: Record<string, boolean>;
  handlers: { hook: string; body: GmlStmt[] }[];
}

interface SeedProject {
  version: number;
  entities: SeedEntity[];
}

const seed: SeedProject = JSON.parse(readFileSync(SEED_PATH, "utf-8"));

// ═══════════════════════════════════════════════════════════════
// Test cases — handlers with NO boilerplate (exact round-trip)
// ═══════════════════════════════════════════════════════════════

interface NoBoilerplateCase {
  objectName: string;
  hook: string;
  fixture: string;
}

const NO_BOILERPLATE_CASES: NoBoilerplateCase[] = [
  { objectName: "o_pass_skill_care_blade", hook: "onFormula", fixture: "gml_Object_o_pass_skill_care_blade_Other_17.json" },
  { objectName: "o_pass_skill_sharpened_edge", hook: "onAttack", fixture: "gml_Object_o_pass_skill_sharpened_edge_Other_15.json" },
  { objectName: "o_pass_skill_gloat", hook: "onKill", fixture: "gml_Object_o_pass_skill_gloat_Other_19.json" },
  { objectName: "o_pass_skill_gloat", hook: "onPreAttack", fixture: "gml_Object_o_pass_skill_gloat_Other_20.json" },
  { objectName: "o_pass_skill_baptism_of_fire", hook: "onTurnCalc", fixture: "gml_Object_o_pass_skill_baptism_of_fire_Other_16.json" },
  { objectName: "o_pass_skill_safe_distance", hook: "onTurnCalc", fixture: "gml_Object_o_pass_skill_safe_distance_Other_16.json" },
  { objectName: "o_pass_skill_pyromania", hook: "onTurnCalc", fixture: "gml_Object_o_pass_skill_pyromania_Other_16.json" },
  { objectName: "o_pass_skill_stamina_training", hook: "passiveCallback", fixture: "gml_Object_o_pass_skill_stamina_training_Other_13.json" },
  { objectName: "o_pass_skill_excess_heat", hook: "onTurnCalc", fixture: "gml_Object_o_pass_skill_excess_heat_Other_16.json" },
  { objectName: "o_b_sharpened_edge", hook: "onTick", fixture: "gml_Object_o_b_sharpened_edge_Other_10.json" },
  { objectName: "o_b_fencer_stance", hook: "onCallback", fixture: "gml_Object_o_b_fencer_stance_Other_14.json" },
  { objectName: "o_b_fencer_stance", hook: "statRecalc", fixture: "gml_Object_o_b_fencer_stance_Other_15.json" },
  { objectName: "o_b_fencer_stance", hook: "onPreAttack", fixture: "gml_Object_o_b_fencer_stance_Other_21.json" },
  { objectName: "o_b_fencer_stance", hook: "onCreate", fixture: "gml_Object_o_b_fencer_stance_Alarm_2.json" },
  { objectName: "o_cut_wave_birth", hook: "onSpawn", fixture: "gml_Object_o_cut_wave_birth_Other_10.json" },
];

describe("round-trip: no boilerplate (exact match)", () => {
  for (const tc of NO_BOILERPLATE_CASES) {
    it(`${tc.objectName} / ${tc.hook}`, () => {
      // Load original fixture with refs resolved to match seed format
      const original = loadResolvedFixture(tc.fixture);
      const originalGml = printBlock(original);

      // Find seed entity + handler
      const entity = seed.entities.find((e) => e.objectName === tc.objectName);
      expect(entity, `entity ${tc.objectName} not in seed`).toBeTruthy();
      const handler = entity!.handlers.find((h) => h.hook === tc.hook);
      expect(handler, `handler ${tc.hook} not in ${tc.objectName}`).toBeTruthy();

      // Assemble event (should add nothing for these hooks)
      const ctx: AssembleContext = {
        kind: entity!.kind as any,
        hook: tc.hook,
        meta: entity!.meta,
      };
      const assembled = assembleEvent(ctx, handler!.body);

      // Print reassembled
      const reassembledGml =
        assembled.map((s) => printStmtStr(s)).join("\n") + "\n";

      expect(reassembledGml).toBe(originalGml);
    });
  }
});

// ═══════════════════════════════════════════════════════════════
// Test cases — handlers WITH boilerplate (structural check)
// ═══════════════════════════════════════════════════════════════

describe("round-trip: with boilerplate (structural equivalence)", () => {
  it("o_cut_wave / onHit (shell)", () => {
    // Load original
    const original: GmlBlock = JSON.parse(
      readFileSync(join(FIXTURE_DIR, "gml_Object_o_cut_wave_Other_10.json"), "utf-8")
    );

    // Find seed entity
    const entity = seed.entities.find((e) => e.objectName === "o_cut_wave")!;
    const handler = entity.handlers.find((h) => h.hook === "onHit")!;

    // Assemble
    const ctx: AssembleContext = {
      kind: "shell",
      hook: "onHit",
      meta: entity.meta,
    };
    const assembled = assembleEvent(ctx, handler.body);

    // The assembled output should have:
    // [0] guard: if(!instance_exists(owner)) exit
    // [1] category = "weapon"
    // [2] if(target.object_index != o_skill_aoe_zone) { ...canvas body... }
    // (no offhand because ctx.weaponType is not set)
    expect(assembled.length).toBeGreaterThanOrEqual(3);

    // Check that the guard is present
    const guard = assembled[0] as any;
    expect(guard.t).toBe("if");
    expect(guard.cond?.t).toBe("unary");

    // Check category assignment
    const cat = assembled[1] as any;
    expect(cat.t).toBe("assign");
    expect(cat.lhs?.name).toBe("category");

    // Check aoe zone wrap
    const aoeWrap = assembled[2] as any;
    expect(aoeWrap.t).toBe("if");
    // The canvas body should be inside
    expect(aoeWrap.then.children.length).toBe(handler.body.length);

    // Verify the canvas body stmts are preserved inside the wrap
    const printedCanvasBody = handler.body.map((s) => printStmtStr(s as GmlStmt)).join("\n");
    const printedAssembledBody = aoeWrap.then.children
      .map((s: GmlStmt) => printStmtStr(s))
      .join("\n");
    expect(printedAssembledBody).toBe(printedCanvasBody);
  });

  it("o_advance / onHit (target)", () => {
    // Load original
    const original: GmlBlock = JSON.parse(
      readFileSync(join(FIXTURE_DIR, "gml_Object_o_advance_Alarm_0.json"), "utf-8")
    );

    // Find seed entity
    const entity = seed.entities.find((e) => e.objectName === "o_advance")!;
    const handler = entity.handlers.find((h) => h.hook === "onHit")!;

    // Assemble
    const ctx: AssembleContext = {
      kind: "target",
      hook: "onHit",
      meta: entity.meta,
    };
    const assembled = assembleEvent(ctx, handler.body);

    // Target onHit boilerplate:
    // [0] guardBothExistWrapper: if(!exists(owner) || !exists(target)) { event_inherited(); exit; }
    // [...] canvas body stmts
    // [-2] playerUIRefresh
    // [-1] event_inherited()

    // Check guard
    const guard = assembled[0] as any;
    expect(guard.t).toBe("if");

    // Check suffix: last should be event_inherited()
    const last = assembled[assembled.length - 1] as any;
    expect(last.t).toBe("call");
    expect(last.fn).toBe("event_inherited");

    // Check second-to-last: playerUIRefresh
    const secondLast = assembled[assembled.length - 2] as any;
    expect(secondLast.t).toBe("if");

    // Check canvas body is in the middle
    // prefix = 1 (guard), suffix = 2 (playerUI + event_inherited)
    const canvasSlice = assembled.slice(1, assembled.length - 2);
    expect(canvasSlice.length).toBe(handler.body.length);

    // Verify body content matches
    const printedCanvas = handler.body.map((s) => printStmtStr(s as GmlStmt)).join("\n");
    const printedSlice = canvasSlice.map((s) => printStmtStr(s)).join("\n");
    expect(printedSlice).toBe(printedCanvas);
  });
});
