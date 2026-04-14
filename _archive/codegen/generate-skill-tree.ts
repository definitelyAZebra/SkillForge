/**
 * Skill tree codegen: SkillTreeFile → CSX code for creating a new category.
 *
 * Generates:
 *   - Phase 6A: Create o_skill_category_xxx object
 *   - Phase 6B: Generate Create_0 (text + skill[] + branch_sprite)
 *   - Phase 6C: Generate Other_24 (ctr_SkillPoint layout + connections)
 *
 * Auto-layout algorithm:
 *   1. Topological sort → assign tiers
 *   2. Within each tier, space nodes evenly
 *   3. Generate ctr_SkillPoint + addConnectedPoints GML
 */

import type { SkillTreeFile, SkillTreeNode, SkillTreeDep } from "../schema/skill";

// ── Tier init data (for Phase 7) ────────────────────────────

export interface CsxTierInit {
  /** Tree name key, e.g. "my_tree" — used for global.my_tree_tier1 */
  treeName: string;
  /** Display name for tier array header, e.g. "My Tree" */
  displayName: string;
  /** Tiers with their ico object names, sorted by tier number */
  tiers: { tier: number; icos: string[] }[];
}

/** Get the ico object name for a skill tree node.
 *  Active project skills use o_skill_{name}_ico.
 *  Passive project skills use o_pass_skill_{name} (no separate _ico object). */
function nodeIcoName(node: SkillTreeNode, passiveNames?: Set<string>): string {
  if (node.ref.type === "project") {
    if (passiveNames?.has(node.ref.skillName)) {
      return `o_pass_skill_${node.ref.skillName}`;
    }
    return `o_skill_${node.ref.skillName}_ico`;
  }
  // Existing refs: ensure the name ends with _ico
  const name = node.ref.objectName;
  return name.endsWith("_ico") ? name : `${name}_ico`;
}

// ── Layout constants (from datamine analysis) ───────────────

/** First node X position */
const START_X = 24;
/** Horizontal spacing between nodes in same tier */
const SPACING_X = 38;
/** First tier Y position */
const START_Y = 55;
/** Vertical spacing between tiers */
const SPACING_Y = 56;

// ── Auto-layout ─────────────────────────────────────────────

export interface LayoutNode {
  index: number;
  tier: number;
  x: number;
  y: number;
  node: SkillTreeNode;
}

/**
 * Assign tiers via topological sort.
 * Nodes with no prerequisites → tier 1.
 * Otherwise tier = max(prereq tiers) + 1.
 */
export function assignTiers(nodes: SkillTreeNode[], deps: SkillTreeDep[]): number[] {
  const n = nodes.length;
  const tiers = new Array<number>(n).fill(1);

  // Build adjacency: for each node, which nodes must come before it?
  const prereqs: number[][] = Array.from({ length: n }, () => []);
  for (const dep of deps) {
    prereqs[dep.to].push(dep.from);
  }

  // Iterative relaxation (handles DAG; cycles would infinite-loop but schema should prevent)
  let changed = true;
  let iterations = 0;
  while (changed && iterations < n) {
    changed = false;
    iterations++;
    for (let i = 0; i < n; i++) {
      if (prereqs[i].length === 0) continue;
      const maxPrereqTier = Math.max(...prereqs[i].map((j) => tiers[j]));
      const needed = maxPrereqTier + 1;
      if (needed > tiers[i]) {
        tiers[i] = needed;
        changed = true;
      }
    }
  }

  return tiers;
}

/**
 * Compute layout positions for all nodes.
 */
export function computeLayout(nodes: SkillTreeNode[], deps: SkillTreeDep[]): LayoutNode[] {
  const tiers = assignTiers(nodes, deps);

  // Group nodes by tier
  const tierGroups = new Map<number, number[]>();
  for (let i = 0; i < nodes.length; i++) {
    const t = tiers[i];
    if (!tierGroups.has(t)) tierGroups.set(t, []);
    tierGroups.get(t)!.push(i);
  }

  const result: LayoutNode[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const tier = tiers[i];
    const group = tierGroups.get(tier)!;
    const posInTier = group.indexOf(i);
    result.push({
      index: i,
      tier,
      x: START_X + posInTier * SPACING_X,
      y: START_Y + (tier - 1) * SPACING_Y,
      node: nodes[i],
    });
  }

  return result;
}

// ── CSX generation ──────────────────────────────────────────

/** Escape a string for C# verbatim string literal (@"...") */
function escapeVerbatim(s: string): string {
  return s.replace(/"/g, '""');
}

/**
 * Get the C# expression that resolves a node's skill object name.
 * Active project refs use o_skill_{name}.
 * Passive project refs use o_pass_skill_{name}.
 * Existing refs use the object name directly.
 */
function nodeObjectName(node: SkillTreeNode, passiveNames?: Set<string>): string {
  if (node.ref.type === "project") {
    if (passiveNames?.has(node.ref.skillName)) {
      return `o_pass_skill_${node.ref.skillName}`;
    }
    return `o_skill_${node.ref.skillName}`;
  }
  return node.ref.objectName;
}

export interface CsxSkillTreeCreation {
  /** Category object name, e.g. "o_skill_category_my_tree" */
  categoryObject: string;
  /** Parent category object, e.g. "o_skill_category_weapon" */
  parentCategoryObject: string;
  /** Display name for the tree tab */
  displayName: string;
  /** Branch sprite name (falls back to a placeholder if not provided) */
  branchSprite: string;
  /** Achievement name (optional) */
  skillAchievement?: string;
  /** Laid-out nodes with positions */
  layout: LayoutNode[];
  /** Dependencies for connection lines */
  dependencies: SkillTreeDep[];
  /** Names of passive skills in this tree (for ico name resolution) */
  passiveNames: Set<string>;
}

/**
 * Build CsxSkillTreeCreation from a SkillTreeFile.
 */
export function buildTreeCreation(file: SkillTreeFile, passiveNames?: Set<string>): CsxSkillTreeCreation {
  const { meta, tree } = file.data;
  const layout = computeLayout(tree.nodes, tree.dependencies);
  const parentObj = tree.parentCategory === "weapon"
    ? "o_skill_category_weapon"
    : "o_skill_category_utility";

  return {
    categoryObject: `o_skill_category_${meta.name}`,
    parentCategoryObject: parentObj,
    displayName: meta.displayName,
    branchSprite: tree.branchSprite ?? "s_combatprowess_branch",
    skillAchievement: tree.skillAchievement,
    layout,
    dependencies: tree.dependencies,
    passiveNames: passiveNames ?? new Set(),
  };
}

/**
 * Build tier init data from a tree creation.
 * Groups layout nodes by tier and collects their ico object names.
 */
export function buildTierInits(creation: CsxSkillTreeCreation): CsxTierInit {
  const tierGroups = new Map<number, string[]>();
  for (const ln of creation.layout) {
    const icoName = nodeIcoName(ln.node, creation.passiveNames);
    if (!tierGroups.has(ln.tier)) tierGroups.set(ln.tier, []);
    tierGroups.get(ln.tier)!.push(icoName);
  }

  const tiers = Array.from(tierGroups.entries())
    .sort(([a], [b]) => a - b)
    .map(([tier, icos]) => ({ tier, icos }));

  const treeName = creation.categoryObject.replace(/^o_skill_category_/, "");

  return {
    treeName,
    displayName: creation.displayName,
    tiers,
  };
}

/**
 * Generate CSX code for creating a new skill tree category.
 */
export function genSkillTreeCreation(creation: CsxSkillTreeCreation): string {
  const lines: string[] = [];
  const cat = creation.categoryObject;

  // ── Phase 6A: Create category object ──
  lines.push("// ── Phase 6A: Create category object ──");
  lines.push(`if (Data.GameObjects.ByName("${cat}") == null)`);
  lines.push("{");
  lines.push("    var catObj = new UndertaleGameObject()");
  lines.push("    {");
  lines.push(`        Name = Data.Strings.MakeString("${cat}")`);
  lines.push("    };");
  lines.push(`    var catParent = Data.GameObjects.ByName("${creation.parentCategoryObject}");`);
  lines.push("    if (catParent != null)");
  lines.push("        catObj.ParentId = catParent;");
  lines.push("    Data.GameObjects.Add(catObj);");
  lines.push("}");
  lines.push("");

  // ── Phase 6B: Generate Create_0 ──
  // The skill array needs runtime-resolved asset IDs, so we build the GML string in C#.
  lines.push("// ── Phase 6B: Generate Create_0 (skill list + metadata) ──");
  lines.push("{");

  // Resolve each skill's ico asset index (skill[] and ctr_SkillPoint use ico objects)
  for (const ln of creation.layout) {
    const icoName = nodeIcoName(ln.node, creation.passiveNames);
    lines.push(`    var ${ln.node.varName}_obj = Data.GameObjects.ByName("${icoName}");`);
  }
  lines.push("");

  // Build the GML string dynamically
  lines.push('    string createGml = "event_inherited();\\n"');
  lines.push(`        + "text = \\"${escapeVerbatim(creation.displayName)}\\";\\n"`);

  // skill = [ico_id1, ico_id2, ...] — must be ico objects, not main skill objects
  lines.push('        + "skill = ["');
  for (let i = 0; i < creation.layout.length; i++) {
    const ln = creation.layout[i];
    const sep = i < creation.layout.length - 1 ? ' + ", "' : "";
    lines.push(`        + (${ln.node.varName}_obj != null ? Data.GameObjects.IndexOf(${ln.node.varName}_obj).ToString() : "/* MISSING: ${nodeIcoName(ln.node, creation.passiveNames)} */")${sep}`);
  }
  lines.push('        + "];\\n"');

  lines.push(`        + "branch_sprite = " + (Data.Sprites.ByName("${creation.branchSprite}") != null ? Data.Sprites.IndexOf(Data.Sprites.ByName("${creation.branchSprite}")).ToString() : "/* SPRITE NOT FOUND */") + ";\\n"`);
  if (creation.skillAchievement) {
    lines.push(`        + "skill_achievement = \\"${escapeVerbatim(creation.skillAchievement)}\\";\\n"`);
  }
  lines.push("        ;");
  lines.push("");

  lines.push("    var importGroup = new UndertaleModLib.Compiler.CodeImportGroup(Data)");
  lines.push("    {");
  lines.push("        AutoCreateAssets = true");
  lines.push("    };");
  lines.push(`    importGroup.QueueReplace("gml_Object_${cat}_Create_0", createGml);`);
  lines.push("");

  // ── Phase 6C: Generate Other_24 (layout + connections) ──
  lines.push("    // ── Phase 6C: Generate Other_24 (layout + connections) ──");
  lines.push('    string layoutGml = "";');

  // ctr_SkillPoint for each node (uses ico objects)
  for (const ln of creation.layout) {
    const icoName = nodeIcoName(ln.node, creation.passiveNames);
    lines.push(`    {`);
    lines.push(`        string idx = ${ln.node.varName}_obj != null ? Data.GameObjects.IndexOf(${ln.node.varName}_obj).ToString() : "/* MISSING: ${icoName} */";`);
    lines.push(`        layoutGml += "var ${ln.node.varName} = new ctr_SkillPoint(connectionsRender, " + idx + ", ${ln.x}, ${ln.y});\\n";`);
    lines.push(`    }`);
  }

  // addConnectedPoints for dependencies
  // Group deps by target
  const depsByTarget = new Map<number, number[]>();
  for (const dep of creation.dependencies) {
    if (!depsByTarget.has(dep.to)) depsByTarget.set(dep.to, []);
    depsByTarget.get(dep.to)!.push(dep.from);
  }
  for (const [toIdx, fromIdxes] of depsByTarget) {
    const toVar = creation.layout[toIdx].node.varName;
    const fromVars = fromIdxes.map((i) => creation.layout[i].node.varName).join(", ");
    lines.push(`    layoutGml += "${toVar}.addConnectedPoints([${fromVars}]);\\n";`);
  }

  lines.push("");
  lines.push(`    importGroup.QueueReplace("gml_Object_${cat}_Other_24", layoutGml);`);
  lines.push("    importGroup.Import();");
  lines.push("}");

  return lines.join("\n");
}
