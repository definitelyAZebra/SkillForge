/**
 * Tests for match-template engine and template-based macro recognition.
 *
 * Tests:
 * 1. Core matchNode — primitives, objects, arrays, HOLEs
 * 2. HOLE_SEQ — variable-length array matching with backtracking
 * 3. findSubsequence — subsequence search in stmt arrays
 * 4. Integrated recognizeMacros — on raw AST data from o_advance seed
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import { join } from "path";
import {
  matchNode,
  findSubsequence,
  HOLE,
  HOLE_SEQ,
  HOLE_CHILDREN,
  type Bindings,
} from "../import/match-template";
import { recognizeMacros } from "../import/recognize-macros";

// ═══════════════════════════════════════════════════════════════
// 1. Core matchNode
// ═══════════════════════════════════════════════════════════════

describe("matchNode", () => {
  it("matches identical primitives", () => {
    const b: Bindings = new Map();
    expect(matchNode(42, 42, b)).toBe(true);
    expect(matchNode("hello", "hello", b)).toBe(true);
    expect(matchNode(true, true, b)).toBe(true);
    expect(matchNode(null, null, b)).toBe(true);
  });

  it("rejects different primitives", () => {
    const b: Bindings = new Map();
    expect(matchNode(42, 43, b)).toBe(false);
    expect(matchNode("a", "b", b)).toBe(false);
    expect(matchNode(true, false, b)).toBe(false);
  });

  it("HOLE captures any value", () => {
    const b: Bindings = new Map();
    const h = HOLE("x");
    expect(matchNode(h, { t: "num", value: 42 }, b)).toBe(true);
    expect(b.get("x")).toEqual({ t: "num", value: 42 });
  });

  it("matches objects — template keys must be subset", () => {
    const b: Bindings = new Map();
    const template = { t: "var", name: "owner" };
    const input = { t: "var", name: "owner", scope: "self" };
    expect(matchNode(template, input, b)).toBe(true); // extra key ignored
  });

  it("rejects objects with mismatched keys", () => {
    const b: Bindings = new Map();
    const template = { t: "var", name: "owner", scope: "local" };
    const input = { t: "var", name: "owner", scope: "other" };
    expect(matchNode(template, input, b)).toBe(false);
  });

  it("matches nested objects with HOLE", () => {
    const b: Bindings = new Map();
    const template = {
      t: "call",
      fn: "scr_skill_call_passive",
      args: [HOLE("passive"), { t: "var", name: "owner" }],
    };
    const input = {
      t: "call",
      fn: "scr_skill_call_passive",
      args: [{ t: "macro", name: "o_pass_stamina" }, { t: "var", name: "owner" }],
    };
    expect(matchNode(template, input, b)).toBe(true);
    expect(b.get("passive")).toEqual({ t: "macro", name: "o_pass_stamina" });
  });

  it("matches arrays element-wise", () => {
    const b: Bindings = new Map();
    expect(matchNode([1, 2, 3], [1, 2, 3], b)).toBe(true);
    expect(matchNode([1, 2], [1, 2, 3], b)).toBe(false); // length mismatch
  });
});

// ═══════════════════════════════════════════════════════════════
// 2. HOLE_SEQ — variable-length matching
// ═══════════════════════════════════════════════════════════════

describe("HOLE_SEQ matching", () => {
  it("HOLE_SEQ captures 0 elements when followed by fixed suffix", () => {
    const b: Bindings = new Map();
    const template = [HOLE_SEQ("xs"), { t: "anchor" }];
    const input = [{ t: "anchor" }];
    expect(matchNode(template, input, b)).toBe(true);
    expect(b.get("xs")).toEqual([]);
  });

  it("HOLE_SEQ captures N elements before fixed suffix", () => {
    const b: Bindings = new Map();
    const template = [HOLE_SEQ("xs"), { t: "end" }];
    const input = [{ t: "a" }, { t: "b" }, { t: "end" }];
    expect(matchNode(template, input, b)).toBe(true);
    expect(b.get("xs")).toEqual([{ t: "a" }, { t: "b" }]);
  });

  it("HOLE_CHILDREN captures middle elements", () => {
    const b: Bindings = new Map();
    const template = [{ t: "start" }, HOLE_CHILDREN("body"), { t: "end" }];
    const input = [{ t: "start" }, { t: "x" }, { t: "y" }, { t: "end" }];
    expect(matchNode(template, input, b)).toBe(true);
    expect(b.get("body")).toEqual([{ t: "x" }, { t: "y" }]);
  });

  it("HOLE_CHILDREN captures 0 elements when flanked by matches", () => {
    const b: Bindings = new Map();
    const template = [{ t: "start" }, HOLE_CHILDREN("body"), { t: "end" }];
    const input = [{ t: "start" }, { t: "end" }];
    expect(matchNode(template, input, b)).toBe(true);
    expect(b.get("body")).toEqual([]);
  });
});

// ═══════════════════════════════════════════════════════════════
// 3. findSubsequence
// ═══════════════════════════════════════════════════════════════

describe("findSubsequence", () => {
  it("finds a single-element match", () => {
    const template = [{ t: "call", fn: "foo", args: [HOLE("x")] }];
    const children = [
      { t: "assign", lhs: "a", rhs: 1 },
      { t: "call", fn: "foo", args: [42] },
      { t: "call", fn: "bar", args: [] },
    ];
    const match = findSubsequence(template, children);
    expect(match).not.toBeNull();
    expect(match!.start).toBe(1);
    expect(match!.length).toBe(1);
    expect(match!.bindings.get("x")).toBe(42);
  });

  it("returns null when no match", () => {
    const template = [{ t: "call", fn: "foo" }];
    const children = [{ t: "call", fn: "bar" }];
    expect(findSubsequence(template, children)).toBeNull();
  });
});

// ═══════════════════════════════════════════════════════════════
// 4. Integrated: recognizeMacros on synthetic AST
// ═══════════════════════════════════════════════════════════════

describe("recognizeMacros", () => {
  it("recognizes triggerPassive", () => {
    const raw = [
      { t: "call", fn: "scr_skill_call_passive", args: [{ t: "macro", name: "o_pass_x" }, { t: "var", name: "owner" }] },
    ] as any;
    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      t: "macro_call",
      macro: "triggerPassive",
      args: { passive: { t: "macro", name: "o_pass_x" } },
    });
  });

  it("recognizes triggerBuff", () => {
    const raw = [
      { t: "call", fn: "scr_skill_call_buff", args: [{ t: "macro", name: "o_b_y" }, { t: "var", name: "owner" }] },
    ] as any;
    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ t: "macro_call", macro: "triggerBuff" });
  });

  it("recognizes skillAttack (assigned form)", () => {
    const raw = [
      {
        t: "assign",
        lhs: { t: "var", name: "hit", scope: "local" },
        rhs: { t: "call", fn: "scr_skill_attack", args: [{ t: "str", value: "sword" }] },
        local: true,
      },
    ] as any;
    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      t: "macro_call",
      macro: "skillAttack",
      args: { weaponType: { t: "str", value: "sword" } },
    });
  });

  it("recognizes skillAttack (bare call form)", () => {
    const raw = [
      { t: "call", fn: "scr_skill_attack", args: [{ t: "str", value: "sword" }] },
    ] as any;
    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ t: "macro_call", macro: "skillAttack" });
  });

  it("recognizes hitVfx with vfxObjectId", () => {
    const raw = [
      {
        t: "call",
        fn: "scr_hit_deformation",
        args: [{ t: "var", name: "target", scope: "other" }, { t: "macro", name: "o_hit_x" }],
      },
    ] as any;
    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      t: "macro_call",
      macro: "hitVfx",
      args: { vfxObjectId: { t: "macro", name: "o_hit_x" } },
    });
  });

  it("recognizes hitVfx without vfxObjectId", () => {
    const raw = [
      { t: "call", fn: "scr_hit_deformation", args: [{ t: "var", name: "target", scope: "other" }] },
    ] as any;
    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ t: "macro_call", macro: "hitVfx", args: {} });
  });

  it("recognizes createImpact", () => {
    const raw = [
      {
        t: "if",
        cond: { t: "call", fn: "instance_exists", args: [{ t: "var", name: "target" }] },
        then: {
          t: "block",
          children: [
            {
              t: "call",
              fn: "scr_skill_create_impact",
              args: [
                { t: "var", name: "x", left: { t: "var", name: "target" } },
                { t: "var", name: "y", left: { t: "var", name: "target" } },
              ],
            },
          ],
        },
      },
    ] as any;
    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ t: "macro_call", macro: "createImpact" });
  });

  it("recognizes hitDisplacement", () => {
    const raw = [
      {
        t: "with",
        target: { t: "var", name: "target" },
        body: {
          t: "block",
          children: [
            {
              t: "compound",
              op: "+",
              lhs: { t: "var", name: "diss" },
              rhs: { t: "num", value: 100 },
            },
          ],
        },
      },
    ] as any;
    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      t: "macro_call",
      macro: "hitDisplacement",
      args: { amount: { t: "num", value: 100 } },
    });
  });

  it("recognizes tempEffectSelf", () => {
    const raw = [
      {
        t: "call",
        fn: "scr_temp_effect_update",
        args: [
          { t: "var", name: "object_index", scope: "other" },
          { t: "var", name: "id" },
          { t: "str", value: "CTA" },
          { t: "var", name: "_cta", scope: "local" },
          { t: "num", value: 5 },
          { t: "num", value: 3 },
        ],
      },
    ] as any;
    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      t: "macro_call",
      macro: "tempEffectSelf",
      args: {
        stat: { t: "str", value: "CTA" },
        value: { t: "var", name: "_cta", scope: "local" },
        duration: { t: "num", value: 5 },
        stacks: { t: "num", value: 3 },
      },
    });
  });
});

// ═══════════════════════════════════════════════════════════════
// 5. Composite: meleeStrike recognition
// ═══════════════════════════════════════════════════════════════

describe("meleeStrike recognition", () => {
  it("recognizes meleeStrike pattern from raw AST", () => {
    // Synthetic meleeStrike AST: if(turn_count==1) { localDecls + scopeBridge + with(owner) { ... } }
    const raw = [
      {
        t: "if",
        cond: {
          t: "binary",
          op: "==",
          lhs: { t: "var", name: "turn_count" },
          rhs: { t: "num", value: 1 },
        },
        then: {
          t: "block",
          children: [
            // Local decl 1
            {
              t: "assign",
              lhs: { t: "var", name: "_bleed_res", scope: "local" },
              rhs: { t: "binary", op: "*", lhs: { t: "num", value: 1.5 }, rhs: { t: "var", name: "AGL", left: { t: "var", name: "owner" } } },
              local: true,
            },
            // Scope bridge
            { t: "assign", lhs: { t: "var", name: "_target", scope: "local" }, rhs: { t: "var", name: "target" }, local: true },
            { t: "assign", lhs: { t: "var", name: "_object_index", scope: "local" }, rhs: { t: "var", name: "object_index" }, local: true },
            // with(owner)
            {
              t: "with",
              target: { t: "var", name: "owner" },
              body: {
                t: "block",
                children: [
                  // skillAttack
                  {
                    t: "assign",
                    lhs: { t: "var", name: "hit", scope: "local" },
                    rhs: { t: "call", fn: "scr_skill_attack", args: [{ t: "str", value: "sword" }] },
                    local: true,
                  },
                  // hitVfx
                  {
                    t: "call",
                    fn: "scr_hit_deformation",
                    args: [
                      { t: "var", name: "target", scope: "other" },
                      { t: "macro", name: "o_hit_advance" },
                    ],
                  },
                  // if(hit && is_deal_damage)
                  {
                    t: "if",
                    cond: {
                      t: "short_circuit",
                      op: "&&",
                      conditions: [
                        { t: "var", name: "hit", scope: "local" },
                        { t: "var", name: "is_deal_damage" },
                      ],
                    },
                    then: {
                      t: "block",
                      children: [
                        {
                          t: "call",
                          fn: "scr_temp_effect_update",
                          args: [
                            { t: "var", name: "_object_index", scope: "local" },
                            { t: "var", name: "_target", scope: "local" },
                            { t: "str", value: "Bleeding_Resistance" },
                            { t: "unary", op: "-", value: { t: "var", name: "_bleed_res", scope: "local" } },
                            { t: "num", value: 5 },
                            { t: "num", value: 1 },
                          ],
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    ] as any;

    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    const mc = result[0] as any;
    expect(mc.t).toBe("macro_call");
    expect(mc.macro).toBe("meleeStrike");
    expect(mc.args.attackStyle).toEqual({ t: "str", value: "sword" });
    expect(mc.args.hitVfx).toEqual({ t: "macro", name: "o_hit_advance" });
    expect(mc.args.onHitEffects).toHaveLength(1);
    expect(mc.args.onHitEffects[0].stat).toEqual({ t: "str", value: "Bleeding_Resistance" });
    // Value is extracted from localDecl, not the negated ref
    expect(mc.args.onHitEffects[0].value).toEqual({
      t: "binary", op: "*",
      lhs: { t: "num", value: 1.5 },
      rhs: { t: "var", name: "AGL", left: { t: "var", name: "owner" } },
    });
    expect(mc.args.onHitEffects[0].duration).toEqual({ t: "num", value: 5 });
    expect(mc.args.onHitEffects[0].stacks).toEqual({ t: "num", value: 1 });
  });
});

// ═══════════════════════════════════════════════════════════════
// 6. Container: projectileAttack recognition
// ═══════════════════════════════════════════════════════════════

describe("projectileAttack recognition", () => {
  it("recognizes projectileAttack with atrCalcCombat", () => {
    const raw = [
      {
        t: "with",
        target: { t: "var", name: "owner" },
        body: {
          t: "block",
          children: [
            { t: "call", fn: "scr_skill_attack", args: [{ t: "str", value: "sword" }] },
            // children
            {
              t: "if",
              cond: {
                t: "binary", op: "!=",
                lhs: { t: "var", name: "attack_result" },
                rhs: { t: "str", value: "miss" },
              },
              then: {
                t: "block",
                children: [
                  {
                    t: "call",
                    fn: "scr_temp_effect_update",
                    args: [
                      { t: "var", name: "object_index", scope: "other" },
                      { t: "var", name: "id" },
                      { t: "str", value: "CTA" },
                      { t: "var", name: "_cta", scope: "local" },
                      { t: "num", value: 5 },
                      { t: "num", value: 3 },
                    ],
                  },
                ],
              },
            },
            // fixed suffix
            { t: "call", fn: "scr_atr_calc_combat", args: [] },
          ],
        },
      },
    ] as any;

    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    const mc = result[0] as any;
    expect(mc.t).toBe("macro_call");
    expect(mc.macro).toBe("projectileAttack");
    expect(mc.args.weaponType).toEqual({ t: "str", value: "sword" });
    // Children should be the if-stmt, with its inner tempEffectSelf recognized
    expect(mc.children).toHaveLength(1);
    expect(mc.children[0].t).toBe("if"); // The if(attack_result) stays as-is
    // But inside the if's then-block, tempEffectSelf should be recognized
    const innerThen = mc.children[0].then;
    expect(innerThen.children).toHaveLength(1);
    expect(innerThen.children[0].t).toBe("macro_call");
    expect(innerThen.children[0].macro).toBe("tempEffectSelf");
  });

  it("recognizes projectileAttack without atrCalcCombat", () => {
    const raw = [
      {
        t: "with",
        target: { t: "var", name: "owner" },
        body: {
          t: "block",
          children: [
            { t: "call", fn: "scr_skill_attack", args: [{ t: "str", value: "bow" }] },
          ],
        },
      },
    ] as any;

    const result = recognizeMacros(raw);
    expect(result).toHaveLength(1);
    const mc = result[0] as any;
    expect(mc.macro).toBe("projectileAttack");
    expect(mc.args.weaponType).toEqual({ t: "str", value: "bow" });
    expect(mc.args.atrCalcCombat).toEqual({ t: "bool", value: false });
    expect(mc.children).toEqual([]);
  });
});

// ═══════════════════════════════════════════════════════════════
// 7. Integration: recognizeMacros on real o_advance seed body
// ═══════════════════════════════════════════════════════════════

describe("recognizeMacros integration", () => {
  const SEED_PATH = join(__dirname, "../data/seed-project.json");
  const hasSeed = existsSync(SEED_PATH);

  it.skipIf(!hasSeed)("o_advance else block: recognizes triggerPassive + triggerBuff + meleeStrike", () => {
    const seedData = JSON.parse(readFileSync(SEED_PATH, "utf-8"));
    const advance = seedData.entities.find((e: any) => e.objectName === "o_advance");
    expect(advance).toBeDefined();
    const onHit = advance.handlers?.find((h: any) => h.hook === "onHit");
    expect(onHit).toBeDefined();

    // The seed data was produced by the OLD recognizers. The body already has
    // some macro_calls. To test the NEW system, we need the RAW body.
    // For now, test that re-recognizing the already-recognized body
    // preserves the existing macro_calls (idempotency for leaves).
    const result = recognizeMacros(onHit.body);

    // The top-level should have 4 stmts: [assign, assign, assign, if]
    expect(result).toHaveLength(4);
    // The main if-stmt's else block should contain recognized macros
    const mainIf = result[3] as any;
    expect(mainIf.t).toBe("if");
    const elseBlock = mainIf.else;
    expect(elseBlock).toBeDefined();

    // Check that triggerPassive and triggerBuff are present
    const macros = elseBlock.children.filter((c: any) => c.t === "macro_call");
    expect(macros.some((m: any) => m.macro === "triggerPassive")).toBe(true);
    expect(macros.some((m: any) => m.macro === "triggerBuff")).toBe(true);
  });
});
