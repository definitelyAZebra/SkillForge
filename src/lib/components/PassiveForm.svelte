<script lang="ts">
  import type { PassiveSkill, PassiveEvents } from "$lib/schema";
  import FormulaEditor from "./FormulaEditor.svelte";

  let { skill = $bindable() }: { skill: PassiveSkill } = $props();

  const WEAPON_TYPES = [
    "", "sword", "axe", "mace", "dagger", "spear",
    "staff", "2hsword", "2haxe", "2hmace", "ranged",
    "dual", "shield",
  ];

  const EVENT_HOOKS: { key: keyof PassiveEvents; label: string; event: string; hint: string }[] = [
    { key: "onCast",     label: "On Cast",      event: "Other_13", hint: "Triggered when skill is activated (cast-time)" },
    { key: "statRecalc", label: "Stat Recalc",   event: "Other_17", hint: "Full override — replaces formula-based generation" },
    { key: "onKill",     label: "On Kill",       event: "Other_19", hint: "Triggered when owner kills an enemy" },
    { key: "preAttack",  label: "Pre-Attack",    event: "Other_20", hint: "Triggered before each attack (stat modification)" },
  ];

  const inp = "bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright focus:border-accent focus:outline-none";

  let activeSection = $state<"formulas" | "events">("formulas");
</script>

<div class="space-y-3">
  <!-- Section tabs -->
  <div class="flex gap-0.5 border-b border-border-subtle -mx-3 px-3">
    {#each [["formulas", "Stat Formulas"], ["events", "Event Hooks"]] as [key, label]}
      <button
        class="px-3 py-1.5 text-xs transition-colors {activeSection === key
          ? 'text-text-bright border-b border-accent bg-bg-elevated'
          : 'text-text-muted hover:text-text-default'}"
        onclick={() => (activeSection = key as typeof activeSection)}
      >
        {label}
      </button>
    {/each}
  </div>

  {#if activeSection === "formulas"}
    <!-- Config -->
    <fieldset class="space-y-1.5">
      <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Config</legend>
      <label class="flex items-center gap-2">
        <span class="w-28 text-xs text-text-muted shrink-0">Weapon</span>
        <select bind:value={skill.weapon} class="{inp} flex-1">
          {#each WEAPON_TYPES as w}
            <option value={w}>{w || "(none)"}</option>
          {/each}
        </select>
        <span class="text-[11px] text-text-faint">weapon type restriction</span>
      </label>
    </fieldset>

    <!-- Stat Formulas (Other_17) -->
    <fieldset class="space-y-1.5">
      <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Stat Formulas (Other_17)</legend>
      <p class="text-[11px] text-text-faint">
        Stat bonuses applied when passive is learned. Each formula generates:<br/>
        <code class="text-[10px] font-mono text-accent/80">ds_map_replace(data, "Stat", expr);</code>
      </p>
      {#if skill.events?.statRecalc}
        <div class="p-2 bg-danger/10 border border-danger/30 rounded-sm">
          <p class="text-[11px] text-danger">
            ⚠ Stat Recalc override is set in Event Hooks — formulas below will be ignored.
          </p>
        </div>
      {/if}
    </fieldset>
    <FormulaEditor bind:formulas={skill.formulas} />

  {:else if activeSection === "events"}
    <!-- Event Hooks -->
    <fieldset class="space-y-3">
      <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Event Hooks</legend>
      <p class="text-[11px] text-text-faint mb-2">
        GML code for passive event hooks. Leave empty to skip generation (or use event_inherited() only).
      </p>
      {#each EVENT_HOOKS as hook}
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <span class="text-xs text-text-default font-medium">{hook.label}</span>
            <span class="text-[10px] font-mono text-text-faint">{hook.event}</span>
          </div>
          <p class="text-[11px] text-text-faint">{hook.hint}</p>
          <textarea
            class="{inp} w-full font-mono min-h-[80px] resize-y"
            placeholder="// {hook.event} GML code"
            value={skill.events?.[hook.key] ?? ""}
            oninput={(e) => {
              const gml = (e.target as HTMLTextAreaElement).value.trim();
              if (!skill.events) skill.events = {};
              if (gml) {
                skill.events = { ...skill.events, [hook.key]: gml };
              } else {
                const { [hook.key]: _, ...rest } = skill.events;
                skill.events = Object.keys(rest).length > 0 ? rest : undefined;
              }
            }}
          ></textarea>
        </div>
      {/each}
    </fieldset>
  {/if}
</div>
