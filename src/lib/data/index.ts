/**
 * Datamine skill tree data — extracted from stoneshard_datamine.
 *
 * Regenerate: `npx tsx scripts/extract-datamine.ts`
 */

import rawData from "./skill-trees.json";

// ── Types ───────────────────────────────────────────────────

export interface DatamineSkillNode {
  objectName: string;
  assetId: number;
  varName: string;
  x: number;
  y: number;
  displayName: { en: string; zh: string };
  prerequisites: string[];
}

export interface DatamineCategory {
  objectName: string;
  displayName: string;
  parentGroup: "weapon" | "magic" | "utility" | "other";
  branchSprite?: number;
  skillAchievement?: string;
  nodes: DatamineSkillNode[];
}

// ── Data ────────────────────────────────────────────────────

export const skillTreeCategories: DatamineCategory[] = rawData as DatamineCategory[];

/** All leaf categories (actual skill trees with nodes) */
export const activeCategories = skillTreeCategories.filter((c) => c.nodes.length > 0);

/** Map: category objectName → DatamineCategory */
export const categoryByName = new Map(
  skillTreeCategories.map((c) => [c.objectName, c]),
);

/** Flat list of all existing skills across all trees */
export const allExistingSkills: Array<DatamineSkillNode & { categoryName: string }> =
  skillTreeCategories.flatMap((cat) =>
    cat.nodes.map((n) => ({ ...n, categoryName: cat.objectName })),
  );

/** Map: skill objectName → node data (for quick lookup) */
export const skillByObjectName = new Map(
  allExistingSkills.map((s) => [s.objectName, s]),
);
