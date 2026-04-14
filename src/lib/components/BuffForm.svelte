<script lang="ts">
  import type { BuffData, BuffParent, StatFormula } from "$lib/schema";
  import FormulaEditor from "./FormulaEditor.svelte";

  let { buff = $bindable() }: { buff: BuffData } = $props();

  const BUFF_PARENTS: { value: BuffParent; label: string; group: string; hint: string; provides: string[] }[] = [
    // --- Positive ---
    { value: "o_buff", label: "Buff (Generic)", group: "Positive", hint: "Basic positive buff, buff_snd=1228", provides: ["Auto sound (positive)"] },
    { value: "o_physical_buff", label: "Physical Buff", group: "Positive", hint: "Auto scr_buff_atr() name lookup + Physical type + speech", provides: ["scr_buff_atr() auto-called", "Physical type label + color", "Speech on apply"] },
    { value: "o_magical_buff", label: "Magical Buff", group: "Positive", hint: "Magical type + passive skill auto-trigger", provides: ["Magical type label", "Auto-triggers passive skill (3511→820)"] },
    { value: "o_mental_buff", label: "Mental Buff", group: "Positive", hint: "Mental type + speech", provides: ["Mental type label + cyan color", "Speech on apply"] },
    { value: "o_invisible_buff", label: "Invisible Buff", group: "Positive", hint: "Hidden, no UI icon, stage starts at 0", provides: ["scr_buff_atr() auto-called", "No UI icon (hidden)", "stage starts at 0", "draw_duration = true"] },
    // --- Staged ---
    { value: "o_buff_stage", label: "Staged Buff", group: "Staged", hint: "Auto merge + event_user(5) hook per turn", provides: ["Stage-based stacking (stack=0)", "Auto merge via Alarm_1", "event_user(5) per-turn hook", "event_user(11) merge notify", "have_stages = true"] },
    { value: "o_buff_stance", label: "Stance Buff", group: "Staged", hint: "Staged + mutual exclusion + weapon check + attack decay", provides: ["All of Staged Buff +", "Mutual exclusion (1 stance per target)", "Weapon type check (Other_16 auto-remove)", "Stage decay on attack (Other_20)", "Off-hand awareness"] },
    { value: "o_buff_maneuver", label: "Maneuver Buff", group: "Special", hint: "Short-term manual trigger, type label", provides: ["Maneuver type label + color"] },
    { value: "o_buff_maneuver_stage", label: "Maneuver Staged", group: "Special", hint: "Maneuver + per-owner merge", provides: ["Stage-based stacking", "Per-owner merge (not per-target)", "event_user(5) per-turn hook"] },
    // --- Negative ---
    { value: "o_debuff", label: "Debuff (Generic)", group: "Negative", hint: "Basic negative debuff, buff_snd=1193", provides: ["Auto sound (negative)"] },
    { value: "o_influence_debuff", label: "Influence Debuff", group: "Negative", hint: "Influence type debuff", provides: ["Influence type label + color"] },
  ];

  const STAGED_PARENTS: BuffParent[] = ["o_buff_stage", "o_buff_stance", "o_buff_maneuver_stage"];

  const WEAPON_TYPES = [
    "", "sword", "axe", "mace", "dagger", "spear",
    "staff", "2hsword", "2haxe", "2hmace", "ranged",
    "dual", "shield",
  ];

  /** Common buff event names with descriptions */
  const EVENT_PRESETS: { name: string; label: string; hint: string; template: string }[] = [
    { name: "Other_14", label: "Stage Advance", hint: "Called when buff reaches a new stage", template: "stage++;\nevent_inherited();" },
    { name: "Other_20", label: "Pre-Attack", hint: "Called before each attack", template: '// Pre-attack logic\nevent_inherited();' },
    { name: "Other_21", label: "Visual Effect", hint: "Called for visual/animation effects", template: '// Visual effect\nscr_guiAnimation_ext(sprite_index, owner.x, owner.y, 0, 0, 1, c_white, 1);' },
    { name: "Alarm_2", label: "Initialization", hint: "Called after buff is first applied", template: 'stage = 1;\nevent_inherited();' },
  ];

  const inp = "bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright focus:border-accent focus:outline-none";
  const lbl = "w-28 text-xs text-text-muted shrink-0";

  let activeSection = $state<"config" | "stats" | "events">("config");

  let isStaged = $derived(STAGED_PARENTS.includes(buff.buffParent));
  let isStance = $derived(buff.buffParent === "o_buff_stance");
  let parentInfo = $derived(BUFF_PARENTS.find(p => p.value === buff.buffParent));

  // Bridge: FormulaEditor bind:formulas <→ buff.behaviors[stage_scaling_stat]
  // $state proxy that syncs mutations back to behaviors array
  let statModifierView: StatFormula[] = $state(
    buff.behaviors
      .filter((b): b is Extract<typeof b, { kind: "stage_scaling_stat" }> => b.kind === "stage_scaling_stat")
      .map(b => ({ stat: b.stat, expr: b.expr }))
  );

  $effect(() => {
    const others = buff.behaviors.filter(b => b.kind !== "stage_scaling_stat");
    buff.behaviors = [
      ...others,
      ...statModifierView.map(f => ({ kind: "stage_scaling_stat" as const, stat: f.stat, expr: f.expr })),
    ];
  });
</script>

<div class="space-y-3">
  <!-- Section tabs -->
  <div class="flex gap-0.5 border-b border-border-subtle -mx-3 px-3">
    {#each [["config", "Config"], ["stats", "Stat Modifiers"], ["events", "Custom Events"]] as [key, label]}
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

  {#if activeSection === "config"}
    <!-- Buff Parent -->
    <fieldset class="space-y-1.5">
      <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Buff Type</legend>
      <label class="flex items-center gap-2">
        <span class={lbl}>Parent Class</span>
        <select bind:value={buff.buffParent} class="{inp} flex-1">
          {#each ["Positive", "Staged", "Special", "Negative"] as group}
            <optgroup label={group}>
              {#each BUFF_PARENTS.filter(p => p.group === group) as p}
                <option value={p.value}>{p.label}</option>
              {/each}
            </optgroup>
          {/each}
        </select>
      </label>
      <!-- Parent capabilities -->
      {#if parentInfo}
        <div class="ml-[7.5rem] p-2 bg-bg-inset/50 rounded-sm border border-border-subtle/50">
          <p class="text-[11px] text-text-faint italic mb-1">{parentInfo.hint}</p>
          <ul class="text-[10px] text-text-faint space-y-0.5">
            {#each parentInfo.provides as cap}
              <li class="flex items-start gap-1">
                <span class="text-accent/60 mt-px">▸</span>
                <span>{cap}</span>
              </li>
            {/each}
          </ul>
        </div>
      {/if}
    </fieldset>

    <!-- Basic Config -->
    <fieldset class="space-y-1.5">
      <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Parameters</legend>
      <label class="flex items-center gap-2">
        <span class={lbl}>Max Duration</span>
        <input type="number" bind:value={buff.maxDuration} min="-1" class="{inp} w-20" />
        <span class="text-[11px] text-text-faint">turns (-1 = permanent)</span>
      </label>
      {#if isStaged}
        <label class="flex items-center gap-2">
          <span class={lbl}>Max Stage</span>
          <input type="number" bind:value={buff.maxStage} min="1" class="{inp} w-20" />
          <span class="text-[11px] text-text-faint">stage cap (parent auto-sets have_stages=true)</span>
        </label>
        <label class="flex items-center gap-2">
          <span class={lbl}>Stack</span>
          <select bind:value={buff.stack} class="{inp} w-20">
            <option value={0}>0 (Merge)</option>
            <option value={1}>1 (Stack)</option>
          </select>
          <span class="text-[11px] text-text-faint">{buff.stack ? "multiple instances can exist" : "re-apply merges into existing"}</span>
        </label>
      {/if}
      <label class="flex items-center gap-2">
        <span class={lbl}>Sound</span>
        <input type="number" bind:value={buff.sound} class="{inp} w-24" placeholder="inherit from parent" />
        <span class="text-[11px] text-text-faint">-4 = none, blank = parent default</span>
      </label>
      <label class="flex items-center gap-2">
        <span class={lbl}>Sprite</span>
        <input
          type="text"
          bind:value={buff.spriteName}
          class="{inp} flex-1 font-mono"
          placeholder="s_b_buff_name"
        />
      </label>
      {#if isStance}
        <label class="flex items-center gap-2">
          <span class={lbl}>Weapon</span>
          <select bind:value={buff.weapon} class="{inp} flex-1">
            {#each WEAPON_TYPES as w}
              <option value={w}>{w || "(any)"}</option>
            {/each}
          </select>
          <span class="text-[11px] text-text-faint">auto-removed if weapon mismatch (Other_16)</span>
        </label>
      {/if}
    </fieldset>

    <!-- Advanced flags -->
    <fieldset class="space-y-1.5">
      <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Advanced</legend>
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          checked={buff.useBuffAtr !== false}
          onchange={(e) => {
            buff.useBuffAtr = (e.target as HTMLInputElement).checked ? undefined : false;
          }}
          class="accent-accent"
        />
        <span class="text-xs text-text-muted">scr_buff_atr()</span>
        <span class="text-[10px] text-text-faint">name/icon lookup from textloader (uncheck for meta-buffs)</span>
      </label>
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          checked={buff.haveDuration !== false}
          onchange={(e) => {
            buff.haveDuration = (e.target as HTMLInputElement).checked ? undefined : false;
          }}
          class="accent-accent"
        />
        <span class="text-xs text-text-muted">Has duration</span>
        <span class="text-[10px] text-text-faint">uncheck for permanent meta-buffs (have_duration = false)</span>
      </label>
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          checked={buff.canSave !== false}
          onchange={(e) => {
            buff.canSave = (e.target as HTMLInputElement).checked ? undefined : false;
          }}
          class="accent-accent"
        />
        <span class="text-xs text-text-muted">Saveable</span>
        <span class="text-[10px] text-text-faint">uncheck if buff shouldn't persist in save files (can_save = false)</span>
      </label>
    </fieldset>

    <!-- Extra Create_0 variables -->
    <fieldset class="space-y-1.5">
      <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Extra Variables (Create_0)</legend>
      <p class="text-[11px] text-text-faint mb-1">Arbitrary variable assignments in Create_0 (e.g. atr = -4, param = -4)</p>
      {#if buff.extraCreateVars}
        {#each Object.entries(buff.extraCreateVars) as [key, value], i}
          <div class="flex items-center gap-1.5">
            <input
              type="text"
              {value}
              class="{inp} w-28 font-mono"
              placeholder="var_name"
              oninput={(e) => {
                // this input is for the key, but we keep the structure simple:
                // rename key by rebuilding the record
                if (!buff.extraCreateVars) return;
                const newKey = (e.target as HTMLInputElement).value;
                const entries = Object.entries(buff.extraCreateVars);
                entries[i] = [newKey, value];
                buff.extraCreateVars = Object.fromEntries(entries);
              }}
            />
            <span class="text-text-faint text-xs">=</span>
            <input
              type="text"
              value={value}
              class="{inp} flex-1 font-mono"
              placeholder="-4"
              oninput={(e) => {
                if (!buff.extraCreateVars) return;
                buff.extraCreateVars = { ...buff.extraCreateVars, [key]: (e.target as HTMLInputElement).value };
              }}
            />
            <button
              onclick={() => {
                if (!buff.extraCreateVars) return;
                const { [key]: _, ...rest } = buff.extraCreateVars;
                buff.extraCreateVars = Object.keys(rest).length > 0 ? rest : undefined;
              }}
              class="text-text-faint hover:text-danger text-xs px-0.5 transition-colors"
            >✕</button>
          </div>
        {/each}
      {/if}
      <button
        onclick={() => {
          buff.extraCreateVars = { ...buff.extraCreateVars, "": "" };
        }}
        class="px-2 py-0.5 text-xs text-accent hover:bg-accent/10 rounded-sm transition-colors"
      >
        + Add Variable
      </button>
    </fieldset>

  {:else if activeSection === "stats"}
    <!-- Stat Modifiers (Other_15) — reuse FormulaEditor -->
    <div class="space-y-1.5">
      <p class="text-[11px] text-text-faint">
        Stat modifiers applied via Other_15. Each formula generates:<br/>
        <code class="text-[10px] font-mono text-accent/80">
          {buff.clearDataMap
            ? "ds_map_clear(other.data); ds_map_add(other.data, \"Stat\", expr);"
            : "ds_map_replace(other.data, \"Stat\", expr);"}
        </code>
      </p>
      <label class="flex items-center gap-2">
        <input
          type="checkbox"
          checked={buff.clearDataMap ?? false}
          onchange={(e) => {
            buff.clearDataMap = (e.target as HTMLInputElement).checked || undefined;
          }}
          class="accent-accent"
        />
        <span class="text-xs text-text-muted">Clear data map first</span>
        <span class="text-[10px] text-text-faint">
          {buff.clearDataMap
            ? "(ds_map_clear + ds_map_add — rebuilds map each stage, used by 15 staged buffs)"
            : "(ds_map_replace — incremental update, default for 39+ buffs)"}
        </span>
      </label>
    </div>
    <FormulaEditor bind:formulas={statModifierView} />

  {:else if activeSection === "events"}
    <!-- Per-turn effects (Other_10) -->
    <fieldset class="space-y-1.5">
      <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Per-Turn Effects (Other_10)</legend>
      <p class="text-[11px] text-text-faint mb-2">
        Raw GML executed each turn. Leave empty to use event_inherited() only.
      </p>
      <textarea
        class="{inp} w-full font-mono min-h-[100px] resize-y"
        placeholder="// per-turn GML code"
        value={(buff.behaviors.find(b => b.kind === "custom" && !("writes" in b)) as { kind: "custom"; gml: string } | undefined)?.gml ?? ""}
        oninput={(e) => {
          const gml = (e.target as HTMLTextAreaElement).value.trim();
          const others = buff.behaviors.filter(b => !(b.kind === "custom" && !("writes" in b)));
          if (gml) {
            buff.behaviors = [...others, { kind: "custom", gml }];
          } else {
            buff.behaviors = others;
          }
        }}
      ></textarea>
    </fieldset>

    <!-- Custom Events (escape hatch) -->
    <fieldset class="space-y-1.5">
      <legend class="text-[11px] font-medium text-text-faint uppercase tracking-wider mb-1">Custom Events</legend>
      <p class="text-[11px] text-text-faint mb-2">
        Additional GML events (e.g. Alarm_2 for initialization). Each entry generates a separate .gml file.
      </p>
      {#if buff.customEvents}
        {#each Object.entries(buff.customEvents) as [eventName, gml], i}
          <div class="p-2 bg-bg-elevated rounded-sm border border-border-subtle space-y-1.5">
            <div class="flex items-center gap-2">
              <input
                type="text"
                value={eventName}
                class="{inp} w-32 font-mono"
                placeholder="Alarm_2"
                oninput={(e) => {
                  const newName = (e.target as HTMLInputElement).value;
                  if (!buff.customEvents || newName === eventName) return;
                  const entries = Object.entries(buff.customEvents);
                  entries[i] = [newName, gml];
                  buff.customEvents = Object.fromEntries(entries);
                }}
              />
              <button
                onclick={() => {
                  if (!buff.customEvents) return;
                  const { [eventName]: _, ...rest } = buff.customEvents;
                  buff.customEvents = Object.keys(rest).length > 0 ? rest : undefined;
                }}
                class="text-text-faint hover:text-danger text-xs px-0.5 transition-colors"
              >✕</button>
            </div>
            <textarea
              class="{inp} w-full font-mono min-h-[60px] resize-y"
              placeholder="// GML code"
              value={gml}
              oninput={(e) => {
                if (!buff.customEvents) return;
                buff.customEvents = { ...buff.customEvents, [eventName]: (e.target as HTMLTextAreaElement).value };
              }}
            ></textarea>
          </div>
        {/each}
      {/if}
      <button
        onclick={() => {
          buff.customEvents = { ...buff.customEvents, [`Event_${Object.keys(buff.customEvents ?? {}).length}`]: "// code" };
        }}
        class="px-2 py-0.5 text-xs text-accent hover:bg-accent/10 rounded-sm transition-colors"
      >
        + Add Event
      </button>
      <!-- Event preset quick-add -->
      {#if EVENT_PRESETS.filter(p => !buff.customEvents?.[p.name]).length > 0}
        <div class="flex items-center gap-1 flex-wrap">
          <span class="text-[10px] text-text-faint">Quick add:</span>
          {#each EVENT_PRESETS.filter(p => !buff.customEvents?.[p.name]) as preset}
            <button
              onclick={() => {
                buff.customEvents = { ...buff.customEvents, [preset.name]: preset.template };
              }}
              class="px-1.5 py-0.5 text-[10px] text-text-muted hover:text-accent border border-border-subtle/50 hover:border-accent/30 rounded-sm transition-colors"
              title={preset.hint}
            >
              {preset.name} ({preset.label})
            </button>
          {/each}
        </div>
      {/if}
    </fieldset>
  {/if}
</div>
