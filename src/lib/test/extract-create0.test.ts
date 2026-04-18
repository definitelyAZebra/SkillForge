/**
 * Tests for Create_0 form field extraction from datamine AST.
 *
 * Loads real datamine ASTs for sword tree skills and verifies
 * extractSkillCreate / extractIcoCreate produce correct EntityMeta.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { extractSkillCreate, extractIcoCreate, extractPassiveCreate } from "../import/extract-create0";
import { generateFullProject } from "../codegen/generate-full";
import type { Entity } from "../schema/entity";
import type { ResolveMaps } from "../import/resolve";

// ── Paths ────────────────────────────────────────────────────

const DATAMINE = join(
  __dirname,
  "../../../../stoneshard_datamine/output/0.9.4.16",
);
const AST_DIR = join(DATAMINE, "AST");
const META_DIR = join(DATAMINE, "meta");

// ── Mock resolve maps (load from real datamine if available) ──

function loadIndexMap(filePath: string): Map<number, string> {
  if (!existsSync(filePath)) return new Map();
  const raw: Record<string, string> = JSON.parse(
    readFileSync(filePath, "utf-8"),
  );
  const map = new Map<number, string>();
  for (const [k, v] of Object.entries(raw)) {
    map.set(Number(k), v);
  }
  return map;
}

function loadMaps(): ResolveMaps {
  return {
    objects: loadIndexMap(join(META_DIR, "object_index_map.json")),
    sounds: loadIndexMap(join(META_DIR, "sound_index_map.json")),
  };
}

function loadAst(filename: string): any {
  const p = join(AST_DIR, filename);
  if (!existsSync(p)) throw new Error(`Missing AST: ${filename}`);
  return JSON.parse(readFileSync(p, "utf-8"));
}

// ═══════════════════════════════════════════════════════════════
// Tests
// ═══════════════════════════════════════════════════════════════

describe("extractSkillCreate", () => {
  const maps = loadMaps();

  it("extracts o_skill_advance Create_0", () => {
    const ast = loadAst("gml_Object_o_skill_advance_Create_0.json");
    const meta = extractSkillCreate(ast, maps);

    expect(meta.spriteTag).toBe("s_advancecast_");
    expect(meta.skillName).toBe("Advance");
    expect(meta.mainSpell).toBe("o_advance");
    expect(meta.attributes).toEqual(["STR", "AGL", "PRC"]);
    expect(meta.skillAtr).toBeUndefined();
    expect((meta as any).legacySkillAtr).toBe(81);
    expect(meta.filter).toBe("scr_line_filter");
    expect(meta.deleteOnLine).toBe(true);
    expect(meta.targetGroup).toBe("o_enemy");
    expect(meta.clickSnd).toBe("snd_sword_preparation_cast");
  });

  it("extracts o_skill_cleave Create_0", () => {
    const ast = loadAst("gml_Object_o_skill_cleave_Create_0.json");
    const meta = extractSkillCreate(ast, maps);

    expect(meta.spriteTag).toBe("s_cleavecast_");
    expect(meta.skillName).toBe("Cleave");
    expect(meta.mainSpell).toBeDefined();
    expect(meta.attributes).toBeDefined();
    expect((meta as any).legacySkillAtr).toBeDefined();
  });

  // o_skill_fencer_stance has no Create_0 override (inherits from parent)

  it("extracts o_skill_keeping_distance Create_0", () => {
    const ast = loadAst("gml_Object_o_skill_keeping_distance_Create_0.json");
    const meta = extractSkillCreate(ast, maps);

    expect(meta.skillName).toBe("Keeping_Distance");
    expect(meta.attributes).toBeDefined();
  });
});

describe("extractIcoCreate", () => {
  const maps = loadMaps();

  it("extracts o_skill_advance_ico Create_0", () => {
    const ast = loadAst("gml_Object_o_skill_advance_ico_Create_0.json");
    const meta = extractIcoCreate(ast, maps);

    expect(meta.unlockAttrs).toEqual(["STR", "AGL", "PRC"]);
    expect(meta.unlockAttrValue).toBe(14);
    expect(meta.unlockLevel).toBe(16);
    expect(meta.unlockTier).toBe("global.swords_tier1");
  });

  it("extracts o_skill_cleave_ico Create_0 (tier 1, no unlock)", () => {
    const ast = loadAst("gml_Object_o_skill_cleave_ico_Create_0.json");
    const meta = extractIcoCreate(ast, maps);

    // Tier 1 skill: no unlock conditions
    expect(meta.unlockAttrs).toBeUndefined();
    expect(meta.unlockLevel).toBeUndefined();
  });
});

describe("extractPassiveCreate", () => {
  const maps = loadMaps();

  it("extracts o_pass_skill_care_blade Create_0", () => {
    const ast = loadAst("gml_Object_o_pass_skill_care_blade_Create_0.json");
    const meta = extractPassiveCreate(ast, maps);

    expect(meta.weapon).toBe("sword");
    expect(meta.skillAtr).toBeDefined();
  });

  it("extracts o_pass_skill_sharpened_edge Create_0", () => {
    const ast = loadAst("gml_Object_o_pass_skill_sharpened_edge_Create_0.json");
    const meta = extractPassiveCreate(ast, maps);

    expect(meta.weapon).toBe("sword");
  });
});

// ═══════════════════════════════════════════════════════════════
// Codegen smoke test: extract → codegen produces valid output
// ═══════════════════════════════════════════════════════════════
// Note: exact datamine match is NOT expected because we resolve
// numeric indices to symbolic names (o_advance instead of 5524).
// This is intentional — symbolic names are better for modding.

describe("skill codegen from extracted meta", () => {
  const SEED_PATH = join(__dirname, "../data/seed-project.json");
  const seed = JSON.parse(readFileSync(SEED_PATH, "utf-8"));

  const skillEntities: Entity[] = seed.entities.filter(
    (e: any) => e.kind === "skill",
  );

  for (const entity of skillEntities) {
    it(`${entity.objectName} produces skill + ico Create_0`, () => {
      const entries = generateFullProject([entity]);

      const skillCreate0 = entries.find((e) =>
        e.name === `gml_Object_${entity.objectName}_Create_0`,
      );
      expect(skillCreate0).toBeDefined();
      expect(skillCreate0!.code).toContain("event_inherited()");
      expect(skillCreate0!.code).toContain(entity.meta?.skillName ?? "");

      const icoCreate0 = entries.find((e) =>
        e.name === `gml_Object_${entity.objectName}_ico_Create_0`,
      );
      expect(icoCreate0).toBeDefined();
      expect(icoCreate0!.code).toContain("event_inherited()");
      expect(icoCreate0!.code).toContain(entity.objectName);
    });
  }
});

// ═══════════════════════════════════════════════════════════════
// Spell Create_0 codegen smoke tests
// ═══════════════════════════════════════════════════════════════

describe("spell codegen from extracted meta", () => {
  const SEED_PATH = join(__dirname, "../data/seed-project.json");
  const seed = JSON.parse(readFileSync(SEED_PATH, "utf-8"));

  const spellEntities: Entity[] = seed.entities.filter(
    (e: any) => ["target", "shell", "birth"].includes(e.kind) && e.meta?.spellAssigns,
  );

  for (const entity of spellEntities) {
    it(`${entity.objectName} produces spell Create_0`, () => {
      const entries = generateFullProject([entity]);

      const create0 = entries.find((e) =>
        e.name === `gml_Object_${entity.objectName}_Create_0`,
      );
      expect(create0).toBeDefined();
      expect(create0!.code).toContain("event_inherited()");

      // Verify assigns are present
      for (const a of entity.meta!.spellAssigns!) {
        expect(create0!.code).toContain(a.name);
      }
    });
  }
});

// ═══════════════════════════════════════════════════════════════
// Buff Create_0 codegen smoke tests
// ═══════════════════════════════════════════════════════════════

describe("buff codegen from extracted meta", () => {
  const SEED_PATH = join(__dirname, "../data/seed-project.json");
  const seed = JSON.parse(readFileSync(SEED_PATH, "utf-8"));

  const buffEntities: Entity[] = seed.entities.filter(
    (e: any) => e.kind === "buff" && (e.meta?.buffPreAtr || e.meta?.buffPostAtr),
  );

  for (const entity of buffEntities) {
    it(`${entity.objectName} produces buff Create_0`, () => {
      const entries = generateFullProject([entity]);

      const create0 = entries.find((e) =>
        e.name === `gml_Object_${entity.objectName}_Create_0`,
      );
      expect(create0).toBeDefined();
      expect(create0!.code).toContain("event_inherited()");
      expect(create0!.code).toContain("scr_buff_atr()");

      // Verify pre/post attrs are present
      for (const a of entity.meta!.buffPreAtr ?? []) {
        expect(create0!.code).toContain(a.name);
      }
      for (const a of entity.meta!.buffPostAtr ?? []) {
        expect(create0!.code).toContain(a.name);
      }
    });
  }
});
