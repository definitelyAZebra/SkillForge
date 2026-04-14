<script lang="ts">
  import type { SpellConfig, SpellParent, EffectBlock, EffectTarget, DamageType } from "$lib/schema";
  import { lit, ref, binop } from "$lib/schema/expr";
  import { exprToGml } from "$lib/codegen/expr-to-gml";
  import type { Expr } from "$lib/schema/expr";

  let { spell = $bindable() }: { spell: SpellConfig } = $props();

  const SPELL_PARENTS: { value: SpellParent; label: string; hint: string }[] = [
    { value: "o_aoe_spell", label: "AoE (Simple)", hint: "Auto-destroy at 5 frames, scr_damage_init" },
    { value: "o_aoe_spell_animated", label: "AoE (Animated)", hint: "castFrame required, animation playback" },
    { value: "o_aoe_spell_multiturn", label: "AoE (Multi-turn)", hint: "skillDuration required" },
    { value: "o_shell", label: "Projectile (Base)", hint: "Tracking, no built-in damage" },
    { value: "o_shell_damage", label: "Projectile (Damage)", hint: "Tracking + damage on hit" },
  ];

  const EFFECT_KINDS: { value: EffectBlock["kind"]; label: string }[] = [
    { value: "weapon_attack", label: "Weapon Attack" },
    { value: "magic_damage", label: "Magic Damage" },
    { value: "apply_buff", label: "Apply Buff" },
    { value: "knockback", label: "Knockback" },
    { value: "chance_effect", label: "Chance Effect" },
    { value: "bleed_check", label: "Bleed Check" },
    { value: "custom", label: "Custom GML" },
  ];

  const DAMAGE_TYPES: DamageType[] = [
    "Slashing", "Piercing", "Blunt", "Rending",
    "Fire", "Shock", "Frost", "Caustic",
    "Poison", "Arcane", "Psionic", "Unholy", "Sacred",
  ];

  const WEAPON_TYPES = [
    "melee", "sword", "axe", "mace", "dagger", "spear",
    "staff", "2hsword", "2haxe", "2hmace", "ranged",
  ];

  /** Common presets for chance_effect */
  const CHANCE_PRESETS: { label: string; resistance: string; effect: string; duration: number }[] = [
    { label: "Stagger", resistance: "Knockback_Resistance", effect: "o_db_stagger", duration: 2 },
    { label: "Daze", resistance: "Stun_Resistance", effect: "o_db_daze", duration: 2 },
    { label: "Immobilize", resistance: "Immobilization_Resistance", effect: "o_db_immobilize", duration: 1 },
    { label: "Stun", resistance: "Stun_Resistance", effect: "o_db_stun", duration: 1 },
  ];

  function createDefaultEffect(kind: EffectBlock["kind"]): EffectBlock {
    switch (kind) {
      case "weapon_attack":
        return { kind: "weapon_attack", weaponType: "melee", hitAnimation: 0, createImpact: false };
      case "magic_damage":
        return { kind: "magic_damage", damages: {} };
      case "apply_buff":
        return { kind: "apply_buff", buffRef: "o_buff_name", duration: lit(5) };
      case "knockback":
        return { kind: "knockback" };
      case "chance_effect":
        return { kind: "chance_effect", chance: lit(100), resistance: "Knockback_Resistance", effect: "o_db_stagger", duration: lit(2) };
      case "bleed_check":
        return { kind: "bleed_check", chance: lit(100) };
      case "custom":
        return { kind: "custom", gml: "// custom code" };
    }
  }

  function addEffect(kind: EffectBlock["kind"]) {
    spell.effects = [...spell.effects, createDefaultEffect(kind)];
  }

  function removeEffect(index: number) {
    spell.effects = spell.effects.filter((_, i) => i !== index);
  }

  function moveEffect(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= spell.effects.length) return;
    const arr = [...spell.effects];
    [arr[index], arr[target]] = [arr[target], arr[index]];
    spell.effects = arr;
  }

  // Simple number extraction from Expr for inline editing
  function exprNum(expr: Expr): number {
    return expr.t === "lit" && typeof expr.v === "number" ? expr.v : 0;
  }

  function exprDisplay(expr: Expr): string {
    return exprToGml(expr);
  }

  // DamageType toggling for magic_damage
  function toggleDamageType(effectIdx: number, dt: DamageType) {
    const effect = spell.effects[effectIdx];
    if (effect.kind !== "magic_damage") return;
    const damages = { ...effect.damages };
    if (dt in damages) {
      delete damages[dt];
    } else {
      damages[dt] = lit(10);
    }
    spell.effects[effectIdx] = { ...effect, damages };
    spell.effects = [...spell.effects]; // trigger reactivity
  }

  function setDamageValue(effectIdx: number, dt: DamageType, val: number) {
    const effect = spell.effects[effectIdx];
    if (effect.kind !== "magic_damage") return;
    spell.effects[effectIdx] = {
      ...effect,
      damages: { ...effect.damages, [dt]: lit(val) },
    };
    spell.effects = [...spell.effects];
  }

  let addMenuOpen = $state(false);

  const inputCls = "bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright focus:border-accent focus:outline-none";
  const labelCls = "w-24 text-xs text-text-muted shrink-0";
</script>

<div class="space-y-3">
  <!-- Spell Config fields -->
  <fieldset class="space-y-1.5">
    <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Spell Config</legend>
    <label class="flex items-center gap-2">
      <span class={labelCls}>Parent</span>
      <select bind:value={spell.parent} class="{inputCls} flex-1">
        {#each SPELL_PARENTS as sp}<option value={sp.value} title={sp.hint}>{sp.label}</option>{/each}
      </select>
    </label>
    {#if spell.parent}
      {@const hint = SPELL_PARENTS.find(sp => sp.value === spell.parent)?.hint}
      {#if hint}
        <p class="text-xs text-text-faint italic ml-[6.5rem]">{hint}</p>
      {/if}
    {/if}
    <label class="flex items-center gap-2">
      <span class={labelCls}>Category</span>
      <input type="text" bind:value={spell.category} class="{inputCls} flex-1" />
    </label>
    <label class="flex items-center gap-2">
      <span class={labelCls}>Sprite</span>
      <input type="text" bind:value={spell.spriteName} class="{inputCls} flex-1 font-mono" placeholder="s_spell_name" />
    </label>

    {#if spell.parent === "o_shell" || spell.parent === "o_shell_damage"}
      <!-- Projectile fields -->
      <label class="flex items-center gap-2">
        <span class={labelCls}>Speed</span>
        <input type="number" bind:value={spell.speed} min="0" class="{inputCls} w-24" />
      </label>
      {#if spell.parent === "o_shell_damage"}
        <label class="flex items-center gap-2">
          <input type="checkbox" bind:checked={spell.canReflect} class="accent-accent" />
          <span class="text-xs text-text-muted">Can Reflect</span>
        </label>
      {/if}
    {:else}
      <!-- AoE fields -->
      {#if spell.parent === "o_aoe_spell_animated"}
        <label class="flex items-center gap-2">
          <span class={labelCls}>Cast Frame</span>
          <input type="number" bind:value={spell.castFrame} min="0" class="{inputCls} w-24" />
        </label>
      {/if}
      {#if spell.parent === "o_aoe_spell_multiturn"}
        <label class="flex items-center gap-2">
          <span class={labelCls}>Duration</span>
          <input type="number" bind:value={spell.skillDuration} min="1" class="{inputCls} w-24" />
        </label>
      {/if}
      <label class="flex items-center gap-2">
        <span class={labelCls}>Speed</span>
        <input type="number" bind:value={spell.speed} min="0" class="{inputCls} w-24" />
      </label>
    {/if}
    <label class="flex items-center gap-2">
      <span class={labelCls}>Sound ID</span>
      <input type="number" bind:value={spell.sound} min="0" class="{inputCls} w-24" />
    </label>
  </fieldset>

  <!-- Effects list -->
  <fieldset class="space-y-1.5">
    <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Effects</legend>

    {#if spell.effects.length === 0}
      <p class="text-text-faint text-xs italic">No effects configured. No spell objects will be generated.</p>
    {/if}

    {#each spell.effects as effect, i (i)}
      <div class="p-2 bg-bg-elevated rounded-sm border border-border-subtle space-y-1.5">
        <!-- Effect header -->
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold text-accent uppercase">{effect.kind.replace("_", " ")}</span>
          <div class="flex items-center gap-1">
            <button onclick={() => moveEffect(i, -1)} disabled={i === 0}
              class="px-1.5 py-0.5 text-xs text-text-muted hover:text-text-default disabled:opacity-30 disabled:cursor-default">↑</button>
            <button onclick={() => moveEffect(i, 1)} disabled={i === spell.effects.length - 1}
              class="px-1.5 py-0.5 text-xs text-text-muted hover:text-text-default disabled:opacity-30 disabled:cursor-default">↓</button>
            <button onclick={() => removeEffect(i)}
              class="px-1.5 py-0.5 text-xs text-danger hover:text-danger/80">✕</button>
          </div>
        </div>

        <!-- weapon_attack -->
        {#if effect.kind === "weapon_attack"}
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Weapon Type</span>
            <select bind:value={effect.weaponType} class="{inputCls} flex-1 text-xs">
              {#each WEAPON_TYPES as wt}<option value={wt}>{wt}</option>{/each}
            </select>
          </label>
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Hit Anim</span>
            <input type="number" bind:value={effect.hitAnimation} min="0" class="{inputCls} w-20 text-xs" />
          </label>
          <label class="flex items-center gap-2">
            <input type="checkbox" bind:checked={effect.createImpact} class="accent-accent" />
            <span class="text-xs text-text-muted">Create Impact</span>
          </label>

        <!-- magic_damage -->
        {:else if effect.kind === "magic_damage"}
          <div class="space-y-1">
            <p class="text-xs text-text-faint">Toggle damage types, set values:</p>
            <div class="flex flex-wrap gap-1">
              {#each DAMAGE_TYPES as dt}
                {@const active = dt in effect.damages}
                <button
                  onclick={() => toggleDamageType(i, dt)}
                  class="px-2 py-0.5 text-xs rounded border transition-colors
                    {active ? 'bg-accent/20 border-accent text-accent' : 'bg-bg-inset border-border-subtle text-text-muted hover:text-text-default'}"
                >{dt}</button>
              {/each}
            </div>
            {#each Object.entries(effect.damages) as [dt, expr]}
              <label class="flex items-center gap-2 mt-1">
                <span class="w-20 text-xs text-text-muted font-mono">{dt}</span>
                <input
                  type="number"
                  value={exprNum(expr)}
                  oninput={(e) => setDamageValue(i, dt as DamageType, Number((e.target as HTMLInputElement).value))}
                  class="{inputCls} w-20 text-xs"
                />
                <span class="text-xs text-text-faint font-mono">{exprDisplay(expr)}</span>
              </label>
            {/each}
          </div>

        <!-- apply_buff -->
        {:else if effect.kind === "apply_buff"}
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Buff Ref</span>
            <input type="text" bind:value={effect.buffRef} class="{inputCls} flex-1 text-xs font-mono" placeholder="o_buff_name" />
          </label>
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Duration</span>
            <input
              type="number"
              value={exprNum(effect.duration)}
              oninput={(e) => {
                spell.effects[i] = { ...effect, duration: lit(Number((e.target as HTMLInputElement).value)) };
                spell.effects = [...spell.effects];
              }}
              class="{inputCls} w-20 text-xs"
            />
          </label>
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Target</span>
            <select
              value={effect.target ?? "target"}
              onchange={(e) => {
                spell.effects[i] = { ...effect, target: (e.target as HTMLSelectElement).value as EffectTarget };
                spell.effects = [...spell.effects];
              }}
              class="{inputCls} w-28 text-xs"
            >
              <option value="target">Target</option>
              <option value="owner">Owner (self)</option>
            </select>
          </label>

        <!-- knockback -->
        {:else if effect.kind === "knockback"}
          <p class="text-xs text-text-faint italic">Knocks back the hit target.</p>
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Distance</span>
            <input
              type="number"
              value={effect.distance ? exprNum(effect.distance) : ""}
              placeholder="default"
              oninput={(e) => {
                const v = Number((e.target as HTMLInputElement).value);
                spell.effects[i] = { ...effect, distance: v > 0 ? lit(v) : undefined };
                spell.effects = [...spell.effects];
              }}
              class="{inputCls} w-20 text-xs"
            />
          </label>

        <!-- chance_effect -->
        {:else if effect.kind === "chance_effect"}
          <div class="flex flex-wrap gap-1 mb-1">
            {#each CHANCE_PRESETS as preset}
              <button
                onclick={() => {
                  spell.effects[i] = { ...effect, resistance: preset.resistance, effect: preset.effect, duration: lit(preset.duration) };
                  spell.effects = [...spell.effects];
                }}
                class="px-2 py-0.5 text-xs rounded border transition-colors
                  {effect.effect === preset.effect ? 'bg-accent/20 border-accent text-accent' : 'bg-bg-inset border-border-subtle text-text-muted hover:text-text-default'}"
              >{preset.label}</button>
            {/each}
          </div>
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Chance %</span>
            <input
              type="number"
              value={exprNum(effect.chance)}
              min="0" max="200"
              oninput={(e) => {
                spell.effects[i] = { ...effect, chance: lit(Number((e.target as HTMLInputElement).value)) };
                spell.effects = [...spell.effects];
              }}
              class="{inputCls} w-20 text-xs"
            />
          </label>
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Resistance</span>
            <input type="text" bind:value={effect.resistance} class="{inputCls} flex-1 text-xs font-mono" placeholder="Knockback_Resistance (optional)" />
          </label>
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Effect Ref</span>
            <input type="text" bind:value={effect.effect} class="{inputCls} flex-1 text-xs font-mono" placeholder="o_db_stagger" />
          </label>
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Duration</span>
            <input
              type="number"
              value={exprNum(effect.duration)}
              min="0"
              oninput={(e) => {
                spell.effects[i] = { ...effect, duration: lit(Number((e.target as HTMLInputElement).value)) };
                spell.effects = [...spell.effects];
              }}
              class="{inputCls} w-20 text-xs"
            />
          </label>
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Target</span>
            <select
              value={effect.target ?? "target"}
              onchange={(e) => {
                spell.effects[i] = { ...effect, target: (e.target as HTMLSelectElement).value as EffectTarget };
                spell.effects = [...spell.effects];
              }}
              class="{inputCls} w-28 text-xs"
            >
              <option value="target">Target</option>
              <option value="owner">Owner (self)</option>
            </select>
          </label>

        <!-- bleed_check -->
        {:else if effect.kind === "bleed_check"}
          <label class="flex items-center gap-2">
            <span class="w-24 text-xs text-text-muted">Chance %</span>
            <input
              type="number"
              value={exprNum(effect.chance)}
              min="0" max="100"
              oninput={(e) => {
                spell.effects[i] = { ...effect, chance: lit(Number((e.target as HTMLInputElement).value)) };
                spell.effects = [...spell.effects];
              }}
              class="{inputCls} w-20 text-xs"
            />
          </label>
          <div class="flex items-center gap-3">
            <label class="flex items-center gap-2">
              <span class="w-24 text-xs text-text-muted">Min Severity</span>
              <input
                type="number"
                value={effect.minSeverity ?? 2}
                min="1" max="10"
                oninput={(e) => {
                  spell.effects[i] = { ...effect, minSeverity: Number((e.target as HTMLInputElement).value) };
                  spell.effects = [...spell.effects];
                }}
                class="{inputCls} w-16 text-xs"
              />
            </label>
            <label class="flex items-center gap-2">
              <span class="text-xs text-text-muted">Max</span>
              <input
                type="number"
                value={effect.maxSeverity ?? 6}
                min="1" max="20"
                oninput={(e) => {
                  spell.effects[i] = { ...effect, maxSeverity: Number((e.target as HTMLInputElement).value) };
                  spell.effects = [...spell.effects];
                }}
                class="{inputCls} w-16 text-xs"
              />
            </label>
          </div>

        <!-- custom -->
        {:else if effect.kind === "custom"}
          <textarea
            bind:value={effect.gml}
            rows="4"
            class="{inputCls} w-full font-mono text-xs resize-y"
            placeholder="// GML code"
          ></textarea>
        {/if}
      </div>
    {/each}

    <!-- Add effect button -->
    <div class="relative">
      <button
        onclick={() => addMenuOpen = !addMenuOpen}
        class="w-full py-1.5 text-xs text-text-muted border border-dashed border-border-subtle rounded hover:text-accent hover:border-accent transition-colors"
      >+ Add Effect</button>
      {#if addMenuOpen}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="absolute top-full left-0 mt-1 w-48 bg-bg-surface border border-border-subtle rounded shadow-lg z-10"
          onmouseleave={() => addMenuOpen = false}>
          {#each EFFECT_KINDS as ek}
            <button
              onclick={() => { addEffect(ek.value); addMenuOpen = false; }}
              class="block w-full text-left px-3 py-1.5 text-xs text-text-default hover:bg-bg-elevated transition-colors"
            >{ek.label}</button>
          {/each}
        </div>
      {/if}
    </div>
  </fieldset>
</div>
