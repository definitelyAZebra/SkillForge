<script lang="ts">
  import type { CsvParams, TargetType, AoePattern, SkillClass, MetaCategory, SkillBranch } from "$lib/schema";

  let { csv = $bindable() }: { csv: CsvParams } = $props();

  const TARGET_TYPES: TargetType[] = ["No Target", "Target Object", "Target Point", "Target Area", "Target Ally"];
  const AOE_PATTERNS: AoePattern[] = ["normal", "circle", "pyramid", "line", "five", "pyramid_shift"];
  const SKILL_CLASSES: SkillClass[] = ["skill", "spell", "attack"];
  const META_CATEGORIES: MetaCategory[] = ["weapon", "utility", "sorcery"];
  const BRANCHES: SkillBranch[] = [
    "none", "sword", "axe", "mace", "dagger", "spear", "staff", "shield", "ranged",
    "2hsword", "2haxe", "2hmace",
    "dual", "combat", "armor", "athletic",
    "pyromancy", "geomancy", "electromancy",
    "sanguimancy", "necromancy",
    "arcanistics", "magic_mastery",
  ];

  const inp = "bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright focus:border-accent focus:outline-none";
  const lbl = "w-24 text-xs text-text-muted shrink-0";
</script>

<div class="space-y-3">
  <!-- Targeting -->
  <fieldset class="space-y-1.5">
    <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Targeting</legend>
    <label class="flex items-center gap-2">
      <span class={lbl}>Target</span>
      <select bind:value={csv.target} class="{inp} flex-1">
        {#each TARGET_TYPES as t}<option value={t}>{t}</option>{/each}
      </select>
    </label>
    <label class="flex items-center gap-2">
      <span class={lbl}>Range</span>
      <input type="number" bind:value={csv.range} min="0" class="{inp} w-20" />
    </label>
    <label class="flex items-center gap-2">
      <span class={lbl}>Pattern</span>
      <select bind:value={csv.pattern} class="{inp} flex-1">
        {#each AOE_PATTERNS as p}<option value={p}>{p}</option>{/each}
      </select>
    </label>
    <label class="flex items-center gap-2">
      <span class={lbl}>AoE Length</span>
      <input type="number" bind:value={csv.aoeLength} min="0" class="{inp} w-20" />
    </label>
    <label class="flex items-center gap-2">
      <span class={lbl}>AoE Width</span>
      <input type="number" bind:value={csv.aoeWidth} min="0" class="{inp} w-20" />
    </label>
  </fieldset>

  <!-- Resources -->
  <fieldset class="space-y-1.5">
    <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Resources</legend>
    <label class="flex items-center gap-2">
      <span class={lbl}>Cooldown</span>
      <input type="number" bind:value={csv.cooldown} min="0" class="{inp} w-20" />
    </label>
    <label class="flex items-center gap-2">
      <span class={lbl}>MP Cost</span>
      <input type="number" bind:value={csv.mpCost} min="0" class="{inp} w-20" />
    </label>
    <label class="flex items-center gap-2">
      <span class={lbl}>Duration</span>
      <input type="number" bind:value={csv.duration} min="0" class="{inp} w-20" />
    </label>
    <label class="flex items-center gap-2">
      <span class={lbl}>FMB</span>
      <input type="number" bind:value={csv.fmb} class="{inp} w-20" />
    </label>
  </fieldset>

  <!-- Classification -->
  <fieldset class="space-y-1.5">
    <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Classification</legend>
    <label class="flex items-center gap-2">
      <span class={lbl}>Class</span>
      <select bind:value={csv.class} class="{inp} flex-1">
        {#each SKILL_CLASSES as c}<option value={c}>{c}</option>{/each}
      </select>
    </label>
    <label class="flex items-center gap-2">
      <span class={lbl}>Category</span>
      <select bind:value={csv.metacategory} class="{inp} flex-1">
        {#each META_CATEGORIES as m}<option value={m}>{m}</option>{/each}
      </select>
    </label>
    <label class="flex items-center gap-2">
      <span class={lbl}>Branch</span>
      <select bind:value={csv.branch} class="{inp} flex-1">
        {#each BRANCHES as b}<option value={b}>{b}</option>{/each}
      </select>
    </label>
    <label class="flex items-center gap-2">
      <span class={lbl}>Startcast</span>
      <input type="text" bind:value={csv.startcast} class="{inp} flex-1" placeholder="s_cleavecast_" />
    </label>
  </fieldset>

  <!-- Flags -->
  <fieldset class="space-y-1.5">
    <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Flags</legend>
    <div class="grid grid-cols-2 gap-x-4 gap-y-1">
      <label class="flex items-center gap-1.5 text-xs text-text-muted">
        <input type="checkbox" bind:checked={csv.canScaleRange} class="accent-accent" /> Scale Range
      </label>
      <label class="flex items-center gap-1.5 text-xs text-text-muted">
        <input type="checkbox" bind:checked={csv.isKnockback} class="accent-accent" /> Knockback
      </label>
      <label class="flex items-center gap-1.5 text-xs text-text-muted">
        <input type="checkbox" bind:checked={csv.isMovement} class="accent-accent" /> Movement
      </label>
      <label class="flex items-center gap-1.5 text-xs text-text-muted">
        <input type="checkbox" bind:checked={csv.isMovingZone} class="accent-accent" /> Moving Zone
      </label>
      <label class="flex items-center gap-1.5 text-xs text-text-muted">
        <input type="checkbox" bind:checked={csv.isCrime} class="accent-accent" /> Crime
      </label>
      <label class="flex items-center gap-1.5 text-xs text-text-muted">
        <input type="checkbox" bind:checked={csv.isAttack} class="accent-accent" /> Attack
      </label>
      <label class="flex items-center gap-1.5 text-xs text-text-muted">
        <input type="checkbox" bind:checked={csv.isStance} class="accent-accent" /> Stance
      </label>
      <label class="flex items-center gap-1.5 text-xs text-text-muted">
        <input type="checkbox" bind:checked={csv.isCharge} class="accent-accent" /> Charge
      </label>
      <label class="flex items-center gap-1.5 text-xs text-text-muted">
        <input type="checkbox" bind:checked={csv.isManeuver} class="accent-accent" /> Maneuver
      </label>
      <label class="flex items-center gap-1.5 text-xs text-text-muted">
        <input type="checkbox" bind:checked={csv.isSpell} class="accent-accent" /> Spell
      </label>
    </div>
  </fieldset>
</div>
