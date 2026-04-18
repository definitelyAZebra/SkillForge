/**
 * Import skill trees from datamine data.
 *
 * Sources:
 *   - skill_trees.json: nodes (skill_key, object, x, y) + edges
 *   - scr_skill_tier_init.gml: tier arrays with asset IDs
 *   - meta/object_index_map.json: asset ID → object name resolution
 *
 * Produces SkillTree[] for SkillForgeFile.skillTrees.
 */

import type { SkillTree, TierDef, TreeEdge, TreeNode } from "../schema/entity";

// ═══════════════════════════════════════════════════════════════
// Datamine → SkillTree shape bridging
// ═══════════════════════════════════════════════════════════════

interface RawTreeNode {
  skill_key: string;
  object: string;
  x: number;
  y: number;
}

interface RawTree {
  nodes: RawTreeNode[];
  edges: [number, number, "and" | "or"][];
}

type RawTreeMap = Record<string, RawTree>;

/** tree ID in skill_trees.json → tier variable prefix in scr_skill_tier_init */
const TREE_TO_TIER_PREFIX: Record<string, string> = {
  sword: "swords",
  axe: "axes",
  mace: "maces",
  dagger: "daggers",
  greatsword: "swords2h",
  shields: "shields",
  staves: "staves",
  bows: "bows",
  dual_wielding: "dualwield",
  polearms: "polearms",
  greatmauls: "greatmaces",
  greataxe: "greataxes",
  combat: "combat",
  athletics: "athletics",
  survival: "survival",
  basic_armor: "armor",
  pyromancy: "pyromancy",
  geomancy: "geomancy",
  electromancy: "electromancy",
  mastery_of_magic: "magic_mastery",
  arcanistics: "arcanistics",
  // basic_skills has no tiers
};

const TREE_METACATEGORY: Record<string, "weapon" | "utility" | "sorcery"> = {
  sword: "weapon",
  axe: "weapon",
  mace: "weapon",
  dagger: "weapon",
  greatsword: "weapon",
  shields: "weapon",
  staves: "weapon",
  bows: "weapon",
  dual_wielding: "weapon",
  polearms: "weapon",
  greatmauls: "weapon",
  greataxe: "weapon",
  combat: "utility",
  athletics: "utility",
  survival: "utility",
  basic_armor: "utility",
  basic_skills: "utility",
  pyromancy: "sorcery",
  geomancy: "sorcery",
  electromancy: "sorcery",
  mastery_of_magic: "sorcery",
  arcanistics: "sorcery",
};

// ═══════════════════════════════════════════════════════════════
// Tier init parsing
// ═══════════════════════════════════════════════════════════════

interface RawTier {
  varName: string;       // e.g. "swords_tier1"
  displayName: string;   // e.g. "Swords"
  assetIds: number[];
}

/**
 * Parse scr_skill_tier_init.gml text into raw tier records.
 *
 * Pattern: global.{name}_tier{N} = ["{DisplayName}", id1, id2, ...];
 */
export function parseTierInit(gmlText: string): RawTier[] {
  const tiers: RawTier[] = [];
  const re = /global\.(\w+)\s*=\s*\["([^"]+)",\s*([\d,\s]+)\]/g;
  let m: RegExpExecArray | null;

  while ((m = re.exec(gmlText)) !== null) {
    const varName = m[1];
    const displayName = m[2];
    const ids = m[3].split(",").map((s) => parseInt(s.trim(), 10));
    tiers.push({ varName, displayName, assetIds: ids });
  }

  return tiers;
}

// ═══════════════════════════════════════════════════════════════
// Main import function
// ═══════════════════════════════════════════════════════════════

/**
 * Build SkillTree[] from datamine data.
 *
 * @param treesJson - Parsed content of skill_trees.json
 * @param tierInitGml - Raw text of scr_skill_tier_init.gml
 * @param objectIndexMap - asset ID (string key) → object name
 * @returns Array of SkillTree objects
 */
export function importSkillTrees(
  treesJson: RawTreeMap,
  tierInitGml: string,
  objectIndexMap: Record<string, string>,
): SkillTree[] {
  const rawTiers = parseTierInit(tierInitGml);

  // Group tiers by prefix: "swords" → [swords_tier1, swords_tier2, ...]
  const tiersByPrefix = new Map<string, RawTier[]>();
  for (const tier of rawTiers) {
    // Extract prefix: "swords_tier1" → "swords"
    const match = tier.varName.match(/^(.+)_tier\d+$/);
    if (!match) continue;
    const prefix = match[1];
    if (!tiersByPrefix.has(prefix)) tiersByPrefix.set(prefix, []);
    tiersByPrefix.get(prefix)!.push(tier);
  }

  const trees: SkillTree[] = [];

  for (const [treeId, raw] of Object.entries(treesJson)) {
    const metacategory = TREE_METACATEGORY[treeId];
    if (!metacategory) {
      console.warn(`⚠️  Unknown tree metacategory: ${treeId}, skipping`);
      continue;
    }

    // Convert nodes
    const nodes: TreeNode[] = raw.nodes.map((n) => ({
      skillKey: n.skill_key,
      object: n.object,
      x: n.x,
      y: n.y,
    }));

    // Convert edges
    const edges: TreeEdge[] = raw.edges.map((e) => ({
      from: e[0],
      to: e[1],
      kind: e[2],
    }));

    // Resolve tiers
    const tierPrefix = TREE_TO_TIER_PREFIX[treeId];
    const tiers: TierDef[] = [];

    if (tierPrefix) {
      const rawTreeTiers = tiersByPrefix.get(tierPrefix) ?? [];
      // Sort by tier number
      rawTreeTiers.sort((a, b) => {
        const na = parseInt(a.varName.match(/_tier(\d+)$/)?.[1] ?? "0", 10);
        const nb = parseInt(b.varName.match(/_tier(\d+)$/)?.[1] ?? "0", 10);
        return na - nb;
      });

      for (const rt of rawTreeTiers) {
        const skills = rt.assetIds
          .map((id) => objectIndexMap[String(id)])
          .filter((name): name is string => {
            if (!name) {
              console.warn(`  ⚠️  Unresolved asset ID in ${rt.varName}`);
              return false;
            }
            return true;
          });

        tiers.push({
          name: rt.varName,
          displayName: rt.displayName,
          skills,
        });
      }
    }

    // Display text from first tier, or capitalize tree ID
    const displayText =
      tiers.length > 0
        ? tiers[0].displayName
        : treeId.charAt(0).toUpperCase() + treeId.slice(1).replace(/_/g, " ");

    trees.push({
      id: treeId,
      displayText,
      metacategory,
      nodes,
      edges,
      tiers,
    });
  }

  // Sort alphabetically by id
  trees.sort((a, b) => a.id.localeCompare(b.id));

  return trees;
}

/**
 * Build a reverse lookup: object name → tier variable name.
 *
 * Used to populate entity.meta.unlockTier from tier membership.
 * e.g. "o_skill_cleave_ico" → "global.swords_tier1"
 */
export function buildTierLookup(trees: readonly SkillTree[]): Map<string, string> {
  const lookup = new Map<string, string>();
  for (const tree of trees) {
    for (const tier of tree.tiers) {
      for (const skill of tier.skills) {
        lookup.set(skill, `global.${tier.name}`);
      }
    }
  }
  return lookup;
}
