/**
 * Project store — reactive state for the current SkillForge project.
 *
 * Uses Svelte 5 runes ($state) for fine-grained reactivity.
 * Single global instance — imported by editor components.
 *
 * Flat entity model: all entities are peers, `kind` differentiates behavior.
 * No SkillUnit grouping — reference relationships are inferred at codegen.
 */

import { EntityKind } from "$lib/schema/entity";
import type {
  Entity,
  EntityKindValue,
  EventHandler,
  EntityMeta,
  SkillTree,
} from "$lib/schema/entity";
import type { GmlStmt } from "$lib/codegen/gml-ast";

// ═══════════════════════════════════════════════════════════════
// Selection state
// ═══════════════════════════════════════════════════════════════

export type Selection =
  | { type: "entity"; entityIdx: number }
  | { type: "handler"; entityIdx: number; hook: string }
  | { type: "tree"; treeIdx: number }
  | null;

// ═══════════════════════════════════════════════════════════════
// Project state
// ═══════════════════════════════════════════════════════════════

let entities = $state<Entity[]>([]);
let skillTrees = $state<SkillTree[]>([]);
let selection = $state<Selection>(null);

// ── Reads ────────────────────────────────────────────────────

export function getEntities(): readonly Entity[] {
  return entities;
}

export function getSkillTrees(): readonly SkillTree[] {
  return skillTrees;
}

export function getSelection(): Selection {
  return selection;
}

export function getSelectedEntity(): Entity | null {
  if (!selection) return null;
  if (selection.type === "tree") return null;
  return entities[selection.entityIdx] ?? null;
}

export function getSelectedTree(): SkillTree | null {
  if (!selection || selection.type !== "tree") return null;
  return skillTrees[selection.treeIdx] ?? null;
}

// ── Selection ────────────────────────────────────────────────

export function selectEntity(entityIdx: number): void {
  selection = { type: "entity", entityIdx };
}

export function selectHandler(entityIdx: number, hook: string): void {
  selection = { type: "handler", entityIdx, hook };
}

export function selectTree(treeIdx: number): void {
  selection = { type: "tree", treeIdx };
}

export function clearSelection(): void {
  selection = null;
}

// ── Entity CRUD ──────────────────────────────────────────────

export function addEntity(kind: EntityKindValue, objectName: string): void {
  const entity: Entity = {
    kind,
    objectName,
    parent: defaultParent(kind),
    handlers: [],
  };
  entities = [...entities, entity];
  selection = { type: "entity", entityIdx: entities.length - 1 };
}

export function removeEntity(entityIdx: number): void {
  entities = entities.filter((_, i) => i !== entityIdx);
  if (selection) {
    if (selection.entityIdx === entityIdx) {
      selection = null;
    } else if (selection.entityIdx > entityIdx) {
      selection = { ...selection, entityIdx: selection.entityIdx - 1 };
    }
  }
}

export function updateEntityKind(entityIdx: number, kind: EntityKindValue): void {
  const entity = entities[entityIdx];
  if (!entity) return;
  entities = entities.with(entityIdx, {
    ...entity,
    kind,
    parent: defaultParent(kind),
    meta: undefined,
    handlers: [],
  });
}

export function updateEntityMeta(entityIdx: number, meta: EntityMeta): void {
  const entity = entities[entityIdx];
  if (!entity) return;
  entities = entities.with(entityIdx, { ...entity, meta });
}

export function updateEntityObjectName(entityIdx: number, objectName: string): void {
  const entity = entities[entityIdx];
  if (!entity) return;
  entities = entities.with(entityIdx, { ...entity, objectName });
}

// ── Handler CRUD ─────────────────────────────────────────────

export function addHandler(entityIdx: number, hook: string): void {
  const entity = entities[entityIdx];
  if (!entity) return;
  if (entity.handlers.some((h) => h.hook === hook)) return;
  const handler: EventHandler = { hook, body: [] };
  entities = entities.with(entityIdx, {
    ...entity,
    handlers: [...entity.handlers, handler],
  });
  selection = { type: "handler", entityIdx, hook };
}

export function removeHandler(entityIdx: number, hook: string): void {
  const entity = entities[entityIdx];
  if (!entity) return;
  entities = entities.with(entityIdx, {
    ...entity,
    handlers: entity.handlers.filter((h) => h.hook !== hook),
  });
  if (
    selection?.type === "handler" &&
    selection.entityIdx === entityIdx &&
    selection.hook === hook
  ) {
    selection = { type: "entity", entityIdx };
  }
}

// ── Handler body editing ─────────────────────────────────────

function updateHandler(entityIdx: number, hook: string, updater: (h: EventHandler) => EventHandler): void {
  const entity = entities[entityIdx];
  if (!entity) return;
  const handlers = entity.handlers.map((h) =>
    h.hook === hook ? updater(h) : h,
  );
  entities = entities.with(entityIdx, { ...entity, handlers });
}

export function updateHandlerBody(entityIdx: number, hook: string, body: readonly GmlStmt[]): void {
  updateHandler(entityIdx, hook, (h) => ({ ...h, body }));
}

export function appendStmt(entityIdx: number, hook: string, stmt: GmlStmt): void {
  updateHandler(entityIdx, hook, (h) => ({ ...h, body: [...h.body, stmt] }));
}

export function removeStmtAt(entityIdx: number, hook: string, index: number): void {
  updateHandler(entityIdx, hook, (h) => ({
    ...h,
    body: h.body.filter((_, i) => i !== index),
  }));
}

export function moveStmt(entityIdx: number, hook: string, from: number, to: number): void {
  updateHandler(entityIdx, hook, (h) => {
    const body = [...h.body];
    const [moved] = body.splice(from, 1);
    body.splice(to, 0, moved);
    return { ...h, body };
  });
}

// ── Load / Reset ─────────────────────────────────────────────

export function loadEntities(data: Entity[], trees?: SkillTree[]): void {
  entities = data;
  skillTrees = trees ?? [];
  selection = null;
}

export function reset(): void {
  entities = [];
  skillTrees = [];
  selection = null;
}

// ── Snapshot (serialization) ─────────────────────────────────

export function getProjectSnapshot(): { version: number; entities: readonly Entity[]; skillTrees?: readonly SkillTree[] } {
  return { version: 1, entities, ...(skillTrees.length > 0 ? { skillTrees } : {}) };
}

// ═══════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════

function defaultParent(kind: EntityKindValue): string {
  switch (kind) {
    case EntityKind.Shell: return "o_shell_damage";
    case EntityKind.Aoe: return "o_aoe_spell";
    case EntityKind.Impact: return "o_spellimpact_damage";
    case EntityKind.Target: return "o_target_spell";
    case EntityKind.Birth: return "o_spellbirth";
    case EntityKind.Tile: return "o_mark_spell_damage";
    case EntityKind.Buff: return "o_buff";
    case EntityKind.Passive: return "o_skill_passive";
    case EntityKind.Skill: return "o_skill";
    default: return "o_skill";
  }
}

/** Display label for entity kinds. */
export const KIND_LABELS: Record<EntityKindValue, string> = {
  shell: "Shell (弹射物)",
  aoe: "AoE (范围法术)",
  impact: "Impact (冲击落点)",
  target: "Target (目标法术)",
  birth: "Birth (施法动画)",
  tile: "Tile (地面效果)",
  buff: "Buff (状态效果)",
  passive: "Passive (被动技能)",
  skill: "Skill (主动技能)",
};

/** Conventional object name prefix for each kind. */
export const KIND_PREFIX: Record<EntityKindValue, string> = {
  shell: "o_",
  aoe: "o_",
  impact: "o_",
  target: "o_",
  birth: "o_",
  tile: "o_",
  buff: "o_b_",
  passive: "o_pass_skill_",
  skill: "o_skill_",
};
