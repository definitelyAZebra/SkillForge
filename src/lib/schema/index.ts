// Entity & event handler types
export type {
  EntityKindValue,
  EventHandler,
  Entity,
  EntityMeta,
  SkillForgeFile,
  SkillTree,
  TreeNode,
  TreeEdge,
  TierDef,
} from "./entity";
export {
  EntityKind,
  SkillForgeFileSchema,
} from "./entity";

// Hook registry
export type { HookDef, DispatchKind, CompositionPath } from "./hooks";
export {
  HOOK_REGISTRY,
  getHooksForKind,
  resolveGmlEvent,
  requiresComposition,
} from "./hooks";

// Migration infrastructure
export { migrateToLatest, registerMigration } from "./migrate";
