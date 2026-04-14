<script lang="ts">
  import type { UnlockConditions } from "$lib/schema";

  let { unlock = $bindable() }: { unlock: UnlockConditions } = $props();

  /** Game attributes that can gate skill unlock */
  const ATTRIBUTES = ["STR", "AGL", "VIT", "PRC", "WIL"];

  const inp = "bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright focus:border-accent focus:outline-none";
  const lbl = "w-24 text-xs text-text-muted shrink-0";

  function addAttribute() {
    // Pick the first attribute not yet used
    const used = new Set(Object.keys(unlock.attributeRequirements));
    const next = ATTRIBUTES.find((a) => !used.has(a));
    if (next) {
      unlock.attributeRequirements = { ...unlock.attributeRequirements, [next]: 0 };
    }
  }

  function removeAttribute(attr: string) {
    const { [attr]: _, ...rest } = unlock.attributeRequirements;
    unlock.attributeRequirements = rest;
  }

  function updateAttributeKey(oldKey: string, newKey: string) {
    if (oldKey === newKey) return;
    const value = unlock.attributeRequirements[oldKey];
    const { [oldKey]: _, ...rest } = unlock.attributeRequirements;
    unlock.attributeRequirements = { ...rest, [newKey]: value };
  }

  function updateAttributeValue(key: string, value: number) {
    unlock.attributeRequirements = { ...unlock.attributeRequirements, [key]: value };
  }

  function addPrerequisite() {
    unlock.prerequisiteSkills = [...unlock.prerequisiteSkills, ""];
  }

  function removePrerequisite(index: number) {
    unlock.prerequisiteSkills = unlock.prerequisiteSkills.filter((_, i) => i !== index);
  }

  function updatePrerequisite(index: number, value: string) {
    unlock.prerequisiteSkills = unlock.prerequisiteSkills.map((v, i) => (i === index ? value : v));
  }
</script>

<div class="space-y-3">
  <!-- Tier & Level -->
  <fieldset class="space-y-1.5">
    <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Requirements</legend>
    <label class="flex items-center gap-2">
      <span class={lbl}>Tier</span>
      <input type="number" bind:value={unlock.tier} min="1" class="{inp} w-20" />
      <span class="text-[10px] text-text-faint">→ tier_to_open</span>
    </label>
    <label class="flex items-center gap-2">
      <span class={lbl}>Level</span>
      <input type="number" bind:value={unlock.levelRequired} min="0" class="{inp} w-20" />
      <span class="text-[10px] text-text-faint">→ level_to_open</span>
    </label>
  </fieldset>

  <!-- Attribute Requirements -->
  <fieldset class="space-y-1.5">
    <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Attribute Requirements</legend>
    {#each Object.entries(unlock.attributeRequirements) as [attr, value], i}
      <div class="flex items-center gap-2">
        <select
          value={attr}
          onchange={(e) => updateAttributeKey(attr, (e.target as HTMLSelectElement).value)}
          class="{inp} w-20"
        >
          {#each ATTRIBUTES as a}
            <option value={a} disabled={a !== attr && a in unlock.attributeRequirements}>{a}</option>
          {/each}
        </select>
        <span class="text-xs text-text-muted">≥</span>
        <input
          type="number"
          value={value}
          onchange={(e) => updateAttributeValue(attr, parseInt((e.target as HTMLInputElement).value) || 0)}
          min="0"
          class="{inp} w-16"
        />
        <button
          onclick={() => removeAttribute(attr)}
          class="text-xs text-danger hover:text-red-400 px-1"
          title="Remove"
        >✕</button>
      </div>
    {/each}
    {#if Object.keys(unlock.attributeRequirements).length < ATTRIBUTES.length}
      <button onclick={addAttribute} class="text-xs text-accent hover:underline">+ Add attribute</button>
    {/if}
    <p class="text-[10px] text-text-faint">→ attributes_names_to_open / attributes_value_to_open</p>
  </fieldset>

  <!-- Prerequisite Skills -->
  <fieldset class="space-y-1.5">
    <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Prerequisite Skills</legend>
    {#each unlock.prerequisiteSkills as prereq, i}
      <div class="flex items-center gap-2">
        <input
          type="text"
          value={prereq}
          oninput={(e) => updatePrerequisite(i, (e.target as HTMLInputElement).value)}
          placeholder="o_skill_name"
          class="{inp} flex-1 font-mono"
        />
        <button
          onclick={() => removePrerequisite(i)}
          class="text-xs text-danger hover:text-red-400 px-1"
          title="Remove"
        >✕</button>
      </div>
    {/each}
    <button onclick={addPrerequisite} class="text-xs text-accent hover:underline">+ Add prerequisite</button>
    <p class="text-[10px] text-text-faint">Modder-only: not emitted to GML (no game equivalent)</p>
  </fieldset>
</div>
