/**
 * Hook registry — maps semantic hook names to GML events per entity kind.
 *
 * Modders see hook names ("onHit", "onTick", "onDamageTaken").
 * Codegen uses this registry to resolve the correct GML event.
 *
 * Composition paths (invisible_buff, shadow subclass) are also declared
 * here so codegen knows when to auto-generate proxy objects.
 */

import type { EntityKindValue } from "./entity";

// ═══════════════════════════════════════════════════════════════
// Hook dispatch types
// ═══════════════════════════════════════════════════════════════

/** How a hook is dispatched at the GML level. */
export type DispatchKind =
  | "event"       // direct GML event on the entity itself
  | "broadcast"   // with(ancestor) { eu(N) } — automatic for all instances
  | "targeted"    // scr_skill_call_passive/buff(objId) — must be registered
  | "self";       // self-invoked (e.g. buff statRecalc from Alarm_2)

/** How a non-native hook is achieved via composition. */
export type CompositionPath =
  | "invisible_buff"    // passive gains buff hooks via proxy invisible_buff
  | "shadow_subclass";  // entity gains targeted dispatch via shadow child

// ═══════════════════════════════════════════════════════════════
// Hook definition
// ═══════════════════════════════════════════════════════════════

export interface HookDef {
  /** Semantic hook name — the key modders use. */
  readonly hook: string;
  /** Which entity kinds natively support this hook. */
  readonly native: readonly EntityKindValue[];
  /** How the hook is dispatched. */
  readonly dispatch: DispatchKind;
  /** GML event identifier, e.g. "Other_10", "Alarm_0". Varies by kind. */
  readonly gmlEvents: Readonly<Partial<Record<EntityKindValue, string>>>;
  /** Composition paths that extend this hook to non-native kinds. */
  readonly composable?: readonly {
    readonly kind: EntityKindValue;
    readonly via: CompositionPath;
  }[];
}

// ═══════════════════════════════════════════════════════════════
// Registry data
// ═══════════════════════════════════════════════════════════════

export const HOOK_REGISTRY: readonly HookDef[] = [
  // ── Universal: every non-skill kind has Create_0 ──
  {
    hook: "onCreate",
    native: ["shell", "aoe", "impact", "target", "birth", "tile", "buff", "passive"],
    dispatch: "event",
    gmlEvents: {
      shell: "Create_0",
      aoe: "Create_0",
      impact: "Create_0",
      target: "Create_0",
      birth: "Create_0",
      tile: "Create_0",
      buff: "Create_0",
      passive: "Create_0",
    },
  },

  // ── Spell/Tile: core behavior hooks ──
  {
    hook: "onHit",
    native: ["shell", "aoe", "impact", "target", "tile"],
    dispatch: "event",
    gmlEvents: {
      shell: "Other_10",
      aoe: "Other_10",
      impact: "Other_11",
      target: "Alarm_0",
      tile: "Other_11",
    },
  },
  {
    hook: "onSpawn",
    native: ["birth"],
    dispatch: "event",
    gmlEvents: { birth: "Other_10" },
  },
  {
    hook: "onTick",
    native: ["tile", "buff"],
    dispatch: "event",
    gmlEvents: { tile: "Other_10", buff: "Other_10" },
  },
  {
    hook: "onExpire",
    native: ["tile"],
    dispatch: "event",
    gmlEvents: { tile: "Other_7" },
  },

  // ── Shell/Aoe/Impact/Target: additional slots ──
  {
    hook: "onPostHit",
    native: ["shell"],
    dispatch: "event",
    gmlEvents: { shell: "Other_11" },
  },
  {
    hook: "onCastFrame",
    native: ["aoe"],
    dispatch: "event",
    gmlEvents: { aoe: "Other_25" },
  },
  {
    hook: "onTargetFind",
    native: ["impact"],
    dispatch: "event",
    gmlEvents: { impact: "Step_0" },
  },
  {
    hook: "onDelayCalc",
    native: ["target"],
    dispatch: "event",
    gmlEvents: { target: "Alarm_10" },
  },
  {
    hook: "onTargetAoe",
    native: ["target"],
    dispatch: "event",
    gmlEvents: { target: "Other_10" },
  },

  // ── Tile: extra slot ──
  {
    hook: "onTileExtra",
    native: ["tile"],
    dispatch: "event",
    gmlEvents: { tile: "Other_12" },
  },

  // ── Buff: external dispatch hooks (8 slots) ──
  {
    hook: "onDamageTaken",
    native: ["buff"],
    dispatch: "broadcast",
    gmlEvents: { buff: "Other_11" },
    composable: [{ kind: "passive", via: "invisible_buff" }],
  },
  {
    hook: "onDealDamage",
    native: ["buff"],
    dispatch: "broadcast",
    gmlEvents: { buff: "Other_12" },
    composable: [{ kind: "passive", via: "invisible_buff" }],
  },
  {
    hook: "onHitReceived",
    native: ["buff"],
    dispatch: "broadcast",
    gmlEvents: { buff: "Other_13" },
    composable: [{ kind: "passive", via: "invisible_buff" }],
  },
  {
    hook: "onCallback",
    native: ["buff"],
    dispatch: "targeted",
    gmlEvents: { buff: "Other_14" },
  },
  {
    hook: "statRecalc",
    native: ["buff"],
    dispatch: "self",
    gmlEvents: { buff: "Other_15" },
  },
  {
    hook: "onKill",
    native: ["buff", "passive"],
    dispatch: "broadcast",
    gmlEvents: { buff: "Other_19", passive: "Other_19" },
    composable: [{ kind: "passive", via: "invisible_buff" }],
  },
  {
    hook: "onPreAttack",
    native: ["buff", "passive"],
    dispatch: "broadcast",
    gmlEvents: { buff: "Other_20", passive: "Other_20" },
    composable: [{ kind: "passive", via: "invisible_buff" }],
  },

  // ── Passive: broadcast hooks (10 slots) ──
  {
    hook: "onDefend",
    native: ["passive"],
    dispatch: "broadcast",
    gmlEvents: { passive: "Other_14" },
  },
  {
    hook: "onAttack",
    native: ["passive"],
    dispatch: "broadcast",
    gmlEvents: { passive: "Other_15" },
  },
  {
    hook: "onTurnCalc",
    native: ["passive"],
    dispatch: "broadcast",
    gmlEvents: { passive: "Other_16" },
  },
  {
    hook: "onFormula",
    native: ["passive"],
    dispatch: "broadcast",
    gmlEvents: { passive: "Other_17" },
  },
  {
    hook: "onDamaged",
    native: ["passive"],
    dispatch: "broadcast",
    gmlEvents: { passive: "Other_22" },
  },
  {
    hook: "onLearn",
    native: ["passive"],
    dispatch: "broadcast",
    gmlEvents: { passive: "Other_20" },
  },
  {
    hook: "passiveCallback",
    native: ["passive"],
    dispatch: "targeted",
    gmlEvents: { passive: "Other_13" },
  },
] as const;

// ═══════════════════════════════════════════════════════════════
// Query helpers
// ═══════════════════════════════════════════════════════════════

/** All hooks available for a given entity kind (native + composable). */
export function getHooksForKind(kind: EntityKindValue): readonly HookDef[] {
  return HOOK_REGISTRY.filter(
    (h) =>
      h.native.includes(kind) ||
      h.composable?.some((c) => c.kind === kind)
  );
}

/** Resolve a hook name to a GML event id for a given entity kind. */
export function resolveGmlEvent(
  hook: string,
  kind: EntityKindValue
): string | undefined {
  const def = HOOK_REGISTRY.find((h) => h.hook === hook);
  return def?.gmlEvents[kind];
}

/** Check if a hook requires composition for the given kind. */
export function requiresComposition(
  hook: string,
  kind: EntityKindValue
): CompositionPath | undefined {
  const def = HOOK_REGISTRY.find((h) => h.hook === hook);
  if (!def) return undefined;
  if (def.native.includes(kind)) return undefined;
  return def.composable?.find((c) => c.kind === kind)?.via;
}
