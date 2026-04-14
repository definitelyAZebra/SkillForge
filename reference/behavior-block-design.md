# BehaviorBlock Design — Phase 1 Spec

> SkillForge v2 Architecture: Projection-based multi-event codegen
>
> Date: 2026-04-10
> Status: APPROVED — implementing

---

## 1. Problem Statement

Current state:
- **SpellForm**: `EffectBlock[]` → all project to `Other_10`. Works well — declarative, composable.
- **BuffForm**: `statModifiers` (Other_15) + `perTurnEffects` (Other_10, custom-only) + `customEvents` (raw GML). No semantic blocks — user writes GML for anything interesting.
- **PassiveForm**: `formulas` (Other_17) + `events` (4 raw GML textareas).

Root cause: EffectBlock is single-event (Other_10 only). Buff/Passive behaviors are inherently **cross-event** — a single semantic unit (e.g. "stage-scaling stat buff") projects fragments into Create_0 + Other_14 + Other_15.

## 2. Core Concept: BehaviorBlock with Projection

A `BehaviorBlock` is a semantic unit that knows how to contribute GML fragments to multiple events.

```
User adds BehaviorBlock → compiler collects projections per event → sorts → emits GML
```

### Compilation pipeline

```
BehaviorBlock[]
  → for each event E:
       fragments = blocks.flatMap(b => b.project(E))
       sort fragments by (phase, then original order for commutative ties)
       emit joinedFragments
```

### Key difference from current EffectBlock

| | EffectBlock (current) | BehaviorBlock (proposed) |
|---|---|---|
| Maps to | 1 event (Other_10) | N events via projection |
| Shared state | None (stateless) | `stateVars` declared, compiler manages init/cleanup |
| Ordering | User-controlled (drag) | Phase-auto + user-controlled within phase |
| Metadata | None | `reads`, `writes`, `phase` |

## 3. Type Definitions

### 3.1 BehaviorBlock (unified)

```typescript
/**
 * A semantic behavior unit. Each kind knows how to project
 * GML fragments into one or more event slots.
 */
export type BehaviorBlock =
  // ── Spell hit effects (project to: spell Other_10) ──────────
  | { kind: "weapon_attack"; weaponType: string; hitAnimation?: number; createImpact?: boolean }
  | { kind: "magic_damage"; damages: Partial<Record<DamageType, Expr>> }

  // ── Shared effects (usable in spell, buff per-turn, passive hooks) ──
  | { kind: "apply_buff"; buffRef: string; duration: Expr; target?: EffectTarget; stage?: Expr }
  | { kind: "chance_effect"; chance: Expr; resistance?: string; effect: string; duration: Expr; target?: EffectTarget }
  | { kind: "knockback"; distance?: Expr; reverse?: boolean }
  | { kind: "bleed_check"; chance: Expr; minSeverity?: number; maxSeverity?: number }
  | { kind: "temp_stat_mod"; stat: string; value: Expr; duration: Expr; target?: EffectTarget; hidden?: boolean }
  | { kind: "self_damage"; amount: Expr }
  | { kind: "mp_drain"; amount: Expr; target?: EffectTarget }

  // ── Buff-specific (project to: Create_0 + Other_14 + Other_15) ──
  | { kind: "stage_scaling_stat"; stat: string; expr: Expr }
  | { kind: "per_turn_heal"; amount: Expr; target?: EffectTarget; healType?: "hp" | "mp" }
  | { kind: "per_turn_body_heal"; amount: Expr }
  | { kind: "init_stat"; stat: string; value: Expr }           // Alarm_2 one-time
  // counter_trigger deferred to Phase 2 (recursive UI complexity)
  | { kind: "animation"; animId: number; target?: EffectTarget }

  // ── Escape hatch ────────────────────────────────────────────
  | { kind: "custom"; gml: string; writes?: string[]; reads?: string[] };
```

### 3.2 Block Algebra Metadata

```typescript
/** Buff event slots that BehaviorBlocks can project to. */
type BuffEventSlot = "Other_10" | "Other_15" | "Alarm_2" | "Other_21";

interface BlockMeta {
  phase: number;              // lower = earlier. 0 = init, 10 = hit, 20 = secondary, 30 = cost, 40 = cleanup
  commutative: boolean;       // same-phase blocks can reorder freely?
  idempotent: boolean;        // duplicate elimination safe?
  reads: ReadonlySet<string>; // e.g. {"hit_result", "target.alive"}
  writes: ReadonlySet<string>;// e.g. {"target.hp", "target.state"}
  buffEvents: readonly BuffEventSlot[];  // Layer 1: which buff events this kind projects to
}

const BLOCK_ALGEBRA: Record<BehaviorBlock["kind"], BlockMeta> = {
  weapon_attack:      { phase: 10, commutative: false, idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.hp", "hit_result"]),  buffEvents: [] },
  magic_damage:       { phase: 10, commutative: false, idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.hp", "damage_vars"]), buffEvents: [] },
  apply_buff:         { phase: 20, commutative: true,  idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.buffs"]),             buffEvents: ["Other_10"] },
  chance_effect:      { phase: 20, commutative: true,  idempotent: false, reads: new Set(["hit_result"]),    writes: new Set(["target.state"]),             buffEvents: ["Other_10"] },
  knockback:          { phase: 20, commutative: true,  idempotent: true,  reads: new Set(["target.alive"]),  writes: new Set(["target.pos"]),               buffEvents: ["Other_10"] },
  bleed_check:        { phase: 20, commutative: true,  idempotent: false, reads: new Set(["hit_result"]),    writes: new Set(["target.bleed"]),             buffEvents: ["Other_10"] },
  temp_stat_mod:      { phase: 20, commutative: true,  idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.stat"]),              buffEvents: ["Other_10"] },
  self_damage:        { phase: 30, commutative: true,  idempotent: false, reads: new Set(["owner.alive"]),   writes: new Set(["owner.hp"]),                 buffEvents: ["Other_10"] },
  mp_drain:           { phase: 30, commutative: true,  idempotent: false, reads: new Set([]),                writes: new Set(["target.mp"]),                buffEvents: ["Other_10"] },
  stage_scaling_stat: { phase: 20, commutative: true,  idempotent: false, reads: new Set(["buff.stage"]),    writes: new Set(["data.*"]),                   buffEvents: ["Other_15"] },
  per_turn_heal:      { phase: 20, commutative: true,  idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.hp"]),                buffEvents: ["Other_10"] },
  per_turn_body_heal: { phase: 20, commutative: true,  idempotent: false, reads: new Set(["target.alive"]),  writes: new Set(["target.body"]),              buffEvents: ["Other_10"] },
  init_stat:          { phase: 0,  commutative: true,  idempotent: true,  reads: new Set([]),                writes: new Set(["data.*"]),                   buffEvents: ["Alarm_2"] },
  // counter_trigger: Phase 2 (recursive nesting)
  animation:          { phase: 40, commutative: true,  idempotent: false, reads: new Set([]),                writes: new Set(["visual"]),                   buffEvents: ["Other_21"] },
  custom:             { phase: 20, commutative: false, idempotent: false, reads: new Set(["*"]),             writes: new Set(["*"]),                        buffEvents: [] },
};
```

### 3.3 Projection Table (which block kinds → which events)

```
                        Create_0  Alarm_2  Other_10  Other_14  Other_15  Other_20  Other_21  Destroy_0
weapon_attack                                 ●
magic_damage                                  ●
apply_buff                                    ●
chance_effect                                 ●
knockback                                     ●
bleed_check                                   ●
temp_stat_mod                                 ●
self_damage                                   ●
mp_drain                                      ●
stage_scaling_stat       ●                              ●         ●
per_turn_heal                                 ●
per_turn_body_heal                            ●
init_stat                          ●
// counter_trigger — deferred to Phase 2
animation                                                                   ●
custom                   (user specifies target event)
```

### 3.4 Three-Layer Architecture (Phase 1 implementation)

Replaces the original `projectBlock()` design with a cleaner separation:

```
Layer 1: BLOCK_ALGEBRA.buffEvents   ← declarative (which events a kind targets)
Layer 2: emitBlock / genEffect      ← imperative (per-kind GML generation, case-by-case)
Layer 3: EVENT_ASSEMBLERS            ← per-event boilerplate wrapping
```

```typescript
/** Layer 1: Generic collection — data-driven via BLOCK_ALGEBRA.buffEvents */
function collectBlocks(behaviors: BehaviorBlock[], event: BuffEventSlot): BehaviorBlock[];

/** Layer 2: Per-kind GML emission — case-by-case in assemblers, shared kinds delegate to genEffect */
// genEffect() exported from generate-skill.ts, handles: apply_buff, chance_effect,
// knockback, bleed_check, temp_stat_mod, self_damage, mp_drain, custom, magic_damage

/** Layer 3: Per-event assembly with boilerplate */
const EVENT_ASSEMBLERS: Record<BuffEventSlot, Assembler> = {
  Other_15: assembleOther15,  // event_inherited prefix + with(target) + ds_map_replace
  Other_10: assembleOther10,  // fragments + event_inherited suffix
  Alarm_2:  assembleAlarm2,   // fragments + event_inherited suffix
  Other_21: assembleOther21,  // raw fragments (no boilerplate)
};
```

Special cases outside the generic loop:
- **Create_0**: Always generated, config-driven (not from behaviors)
- **Other_14**: Auto-generated when `stage_scaling_stat` exists + `maxStage > 1` + no custom override
- **Custom events**: Escape hatch, emitted last from `customEvents` dict

Example: `stage_scaling_stat { stat: "CRT", expr: lit(5) }` in a buff with maxStage=3:

```
Other_15:   "ds_map_replace(other.data, \"CRT\", 5 * other.stage);"  (via assembleOther15)
Other_14:   "stage++;\nevent_inherited();"                           (auto-generated)
```

## 4. Schema Evolution

### 4.1 Phase 1: BuffData changes

```typescript
// Before (current)
export interface BuffData {
  // ... config fields stay ...
  statModifiers: StatFormula[];        // Other_15 only
  perTurnEffects?: EffectBlock[];      // Other_10, custom-only in practice
  customEvents?: Record<string, string>;
}

// After (Phase 1)
export interface BuffData {
  // ... config fields stay ...
  behaviors: BehaviorBlock[];          // NEW: replaces statModifiers + perTurnEffects
  customEvents?: Record<string, string>; // KEPT: escape hatch for unmodeled events
}
```

### 4.2 Migration

```
statModifiers[{stat, expr}]  →  behaviors[{kind: "stage_scaling_stat", stat, expr, maxStage}]
                                 OR behaviors[{kind: "init_stat", stat, value}]  (if no staging)
perTurnEffects[{kind:"custom", gml}]  →  behaviors[{kind: "custom", gml}]
```

Version bump: `version: 2` for buff files. Migration function reads v1, emits v2.

### 4.3 Spell EffectBlock — unchanged in Phase 1

SpellConfig.effects stays as `EffectBlock[]`. In Phase 2, EffectBlock becomes an alias for BehaviorBlock (they already have overlapping kinds). No code change needed in Phase 1.

### 4.4 Passive — unchanged in Phase 1

PassiveForm keeps `formulas` + `events`. Phase 2 will convert `events` to `BehaviorBlock[]`.

## 5. Codegen Architecture

### 5.1 `generate-buff.ts` — three-layer generic loop

```typescript
export function generateBuff(file: BuffFile): GeneratedEvent[] {
  const { meta, buff } = file.data;
  const results: GeneratedEvent[] = [];

  // Create_0 (always, config-driven)
  results.push({ filename: ..., code: genBuffCreate(buff) });

  // Generic event loop (Layer 1 → 2 → 3)
  for (const event of BUFF_EVENT_ORDER) {
    const blocks = collectBlocks(buff.behaviors, event);  // Layer 1
    if (blocks.length === 0 || buff.customEvents?.[event]) continue;
    results.push({ filename: ..., code: EVENT_ASSEMBLERS[event](blocks, buff) });  // Layer 2+3

    // Other_14 auto-generation (after Other_15)
    if (event === "Other_15" && buff.maxStage > 1 && !buff.customEvents?.Other_14)
      results.push({ filename: ..., code: "stage++;\nevent_inherited();" });
  }

  // Custom events (escape hatch)
  if (buff.customEvents) { ... }
  return results;
}
```

### 5.2 Event assembly boilerplate

| Event | Assembler | Boilerplate |
|-------|-----------|-------------|
| Create_0 | `genBuffCreate` | Config-driven (not in generic loop) |
| Other_15 | `assembleOther15` | `event_inherited()` prefix + `with(target){` wrapper + ds_map ops + `}` |
| Other_14 | (auto-generated) | `stage++; event_inherited()` — conditional on staging |
| Other_10 | `assembleOther10` | fragments + `event_inherited()` suffix. Shared kinds delegate to `genEffect` |
| Alarm_2 | `assembleAlarm2` | fragments + `event_inherited()` suffix |
| Other_21 | `assembleOther21` | Raw fragments (no boilerplate) |

### 5.3 Shared effect emitter

`genEffect()` is exported from `generate-skill.ts` and shared between spell and buff codegen.
Handles: apply_buff, chance_effect, knockback, bleed_check, temp_stat_mod, self_damage, mp_drain, custom, magic_damage.
Buff-specific kinds (stage_scaling_stat, per_turn_heal, per_turn_body_heal, init_stat, animation) have dedicated emitters in the per-event assemblers.

## 6. UI: BuffForm Changes

### 6.1 Replace Stats + Events tabs with unified Behaviors tab

```
Before:  [Config] [Stat Modifiers] [Custom Events]
After:   [Config] [Behaviors]      [Advanced]
```

**Behaviors tab**: List of BehaviorBlocks with:
- "+ Add Behavior" dropdown (like SpellForm's "+ Add Effect")
- Each block has a typed form panel (like SpellForm's per-kind panels)
- Drag to reorder (but compiler auto-sorts by phase — order only matters within same phase)

**Advanced tab**: raw `customEvents` escape hatch (for unmodeled events).

### 6.2 Block kind categories in dropdown

```
Stat Effects:
  - Stage-Scaling Stat     (stat_scaling_stat)
  - One-Time Stat Init     (init_stat)

Per-Turn Effects:
  - Heal (HP/MP)           (per_turn_heal)
  - Body Part Heal         (per_turn_body_heal)

Triggers:
  - Counter Trigger        (counter_trigger)

Visual:
  - Animation              (animation)

Shared:
  - Apply Buff             (apply_buff)
  - Chance Effect          (chance_effect)
  - Temp Stat Mod          (temp_stat_mod)
  - Custom GML             (custom)
```

## 7. What Phase 1 Does NOT Do

- **No auto-sorting by phase** — blocks render and compile in user order. Phase metadata is recorded but not enforced.
- **No write-set conflict detection** — metadata is there but no lint pass.
- **No passive BehaviorBlock** — passive keeps raw GML hooks.
- **No spell migration** — EffectBlock unchanged.
- **No session type / lifecycle validation**.

These are all Phase 2+ and build on Phase 1 metadata.

## 8. Test Plan

1. **Migration test**: v1 BuffData with statModifiers → v2 BuffData with behaviors, output unchanged
2. **Projection tests**: Each block kind → verify correct fragments in correct events
3. **steel_feast E2E**: Convert existing steel_feast fixture to v2 format, verify same GML output
4. **Assembly test**: Multiple blocks → verify event_inherited placement, with(target) wrapping
5. **Custom block**: Verify custom GML lands in user-specified event

## 9. Resolved Decisions

1. **`statModifiers` absorbed** into `behaviors`. No separate field. Simpler model.

2. **`maxStage` derived** from behaviors: `max(b.maxStage for b where kind === "stage_scaling_stat")`, default 1. `maxDuration`, `stack`, `sound`, `weapon` stay as explicit config (no corresponding behavior block).

3. **`counter_trigger` deferred** to Phase 2. Recursive BehaviorBlock[] nesting requires separate UI design. Phase 1 uses `custom` escape hatch.

4. **`init_stat` and `stage_scaling_stat` are separate kinds.** Different events (Alarm_2 vs Other_15), different semantics (one-time snapshot vs periodic recalc), different lifecycle.

5. **Other_15 scoping is buff-level**, not block-level. The `useBuffAtr` flag determines whether projection wraps stat blocks in `with(target) { other.data }` (atr buffs) or bare `data` (non-atr). No new block kind needed.

## 10. Theoretical Underpinning (reference, not Phase 1 scope)

### Expressiveness Hierarchy

```
Phase 1:   Pure functions (Expr) + first-order blocks + projection   (~85-90% coverage)
Phase 2:   + bounded loop + for_each_in_area + conditional block     (~95%)
Phase 3?:  + chain (State monad) + cross-entity stat channels        (~98%)
Never:     Dependent jump types, meta-programming (custom escape hatch)
```

### Why analysis stays decidable

- Our blocks live in first-order logic (Expr = first-order terms, BehaviorBlock = first-order sentences)
- BLOCK_ALGEBRA operates at second-order (quantifies over block kinds) but each order only sees the next as data
- No loops in Phase 1 → write set inference always terminates
- Phase 2 bounded loops: analysis treats loop body as opaque (writes = ⊤), codegen unrolls normally
- Custom blocks: opaque by default, partial transparency via optional writes declaration

### Conditional block (Phase 2 design note)

Conditional breaks commutativity. Mitigation: overapproximate writes = union of then/else branches. Sound but conservative — some safe reorderings rejected. Acceptable at our scale.
