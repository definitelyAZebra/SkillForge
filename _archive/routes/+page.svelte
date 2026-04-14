<script lang="ts">
  import { createActiveSkill, createPassiveSkill, createBuff, createSkillTree, createProject } from "$lib/schema";
  import type { SkillFile, BuffFile, SkillTreeFile, ProjectFile } from "$lib/schema";
  import { generateSkill, generateCsvRow, generateNameEntry, generateInfoEntry, generateCsx, generateBuff, skillObjectDefs, buffObjectDefs, buildTreeCreation, buildProjectInjection } from "$lib/codegen";
  import type { GeneratedEvent, CsxSkillInjection } from "$lib/codegen";
  import { saveProjectFile, openProjectFile, exportFiles, exportCsx } from "$lib/file-io";
  import CsvForm from "$lib/components/CsvForm.svelte";
  import GmlPreview from "$lib/components/GmlPreview.svelte";
  import FormulaEditor from "$lib/components/FormulaEditor.svelte";
  import SpellForm from "$lib/components/SpellForm.svelte";
  import UnlockForm from "$lib/components/UnlockForm.svelte";
  import SkillTreeEditor from "$lib/components/SkillTreeEditor.svelte";
  import BuffForm from "$lib/components/BuffForm.svelte";
  import PassiveForm from "$lib/components/PassiveForm.svelte";

  type SelectedItem =
    | { type: "skill"; index: number }
    | { type: "buff"; index: number }
    | { type: "tree"; index: number }
    | null;

  let project = $state<ProjectFile>(createProject("my_mod"));
  let selected = $state<SelectedItem>(null);
  let activeTab = $state<"csv" | "formulas" | "spell" | "unlock" | "passive">("csv");
  let currentPath = $state<string | undefined>(undefined);
  let statusMsg = $state("");

  // Convenience: get selected skill/buff/tree as SkillFile/BuffFile/SkillTreeFile wrappers
  const selectedSkillFile = $derived.by((): SkillFile | null => {
    if (!selected || selected.type !== "skill") return null;
    const sp = project.data.skills[selected.index];
    if (!sp) return null;
    return { $schema: "skillforge", version: project.version, data: sp };
  });

  const selectedBuffFile = $derived.by((): BuffFile | null => {
    if (!selected || selected.type !== "buff") return null;
    const bp = project.data.buffs[selected.index];
    if (!bp) return null;
    return { $schema: "skillforge-buff", version: project.version, data: bp };
  });

  const selectedTreeFile = $derived.by((): SkillTreeFile | null => {
    if (!selected || selected.type !== "tree") return null;
    const tp = project.data.trees[selected.index];
    if (!tp) return null;
    return { $schema: "skillforge-tree", version: project.version, data: tp };
  });

  // Generate CSX from entire project
  const csxScript = $derived.by((): string | null => {
    const injection = buildProjectInjection(project.data);
    if (injection.objects.length === 0 && injection.events.length === 0
        && !injection.csvRows && !injection.textEntries && !injection.skillTreeCreations) {
      return null;
    }
    return generateCsx(injection);
  });

  // Generate preview events for selected item
  const previewEvents = $derived.by((): GeneratedEvent[] => {
    const events: GeneratedEvent[] = [];

    if (selected?.type === "skill" && selectedSkillFile) {
      events.push(...generateSkill(selectedSkillFile));
      const skill = selectedSkillFile.data.skill;
      if (skill.type === "active") {
        const name = selectedSkillFile.data.meta.name;
        const displayName = selectedSkillFile.data.meta.displayName;
        const spellBirth = skill.spell.effects.length > 0 ? `o_${name}_birth` : "";
        const csvRow = generateCsvRow(displayName, spellBirth, skill.csv);
        events.push({ filename: "csv_row.json", code: JSON.stringify(csvRow, null, 2) });
        const nameEntry = generateNameEntry(name, displayName);
        const infoEntry = generateInfoEntry(name, selectedSkillFile.data.meta.description || "(description)");
        events.push({
          filename: "text_entries.json",
          code: JSON.stringify({ skill_name_text: { [nameEntry.key]: nameEntry.translations }, skill_info_text: { [infoEntry.key]: infoEntry.translations } }, null, 2),
        });
      }
    } else if (selected?.type === "buff" && selectedBuffFile) {
      events.push(...generateBuff(selectedBuffFile));
    } else if (selected?.type === "tree" && selectedTreeFile) {
      // Tree preview is the tree CSX
    }

    if (csxScript) {
      events.push({ filename: `inject_${project.data.meta.name}.csx`, code: csxScript });
    }
    return events;
  });

  // ── Item management ──────────────────────────────────────

  function addSkill(passive = false) {
    const name = `${passive ? "passive" : "skill"}_${project.data.skills.length + 1}`;
    const creator = passive ? createPassiveSkill : createActiveSkill;
    project.data.skills = [...project.data.skills, creator(name).data];
    selected = { type: "skill", index: project.data.skills.length - 1 };
    activeTab = passive ? "passive" : "csv";
  }

  function addBuff() {
    const name = `buff_${project.data.buffs.length + 1}`;
    project.data.buffs = [...project.data.buffs, createBuff(name).data];
    selected = { type: "buff", index: project.data.buffs.length - 1 };
  }

  function addTree() {
    const name = `tree_${project.data.trees.length + 1}`;
    project.data.trees = [...project.data.trees, createSkillTree(name).data];
    selected = { type: "tree", index: project.data.trees.length - 1 };
  }

  function removeItem(type: "skill" | "buff" | "tree", index: number) {
    if (type === "skill") {
      project.data.skills = project.data.skills.filter((_, i) => i !== index);
    } else if (type === "buff") {
      project.data.buffs = project.data.buffs.filter((_, i) => i !== index);
    } else {
      project.data.trees = project.data.trees.filter((_, i) => i !== index);
    }
    if (selected?.type === type && selected.index === index) {
      selected = null;
    } else if (selected?.type === type && selected.index > index) {
      selected = { type, index: selected.index - 1 };
    }
  }

  // ── File operations ──────────────────────────────────────

  function showStatus(msg: string) {
    statusMsg = msg;
    setTimeout(() => { if (statusMsg === msg) statusMsg = ""; }, 3000);
  }

  async function handleSave() {
    try {
      const path = await saveProjectFile(project, currentPath);
      if (path) {
        currentPath = path;
        showStatus(`Saved to ${path}`);
      }
    } catch (e) {
      showStatus(`Save failed: ${e}`);
    }
  }

  async function handleOpen() {
    try {
      const result = await openProjectFile();
      if (result) {
        project = result.project;
        currentPath = result.path;
        selected = null;
        showStatus(`Opened ${result.path}`);
      }
    } catch (e) {
      showStatus(`Open failed: ${e}`);
    }
  }

  async function handleExport() {
    try {
      const extra = csxScript ? [{ name: `inject_${project.data.meta.name}.csx`, content: csxScript }] : undefined;
      const count = await exportFiles(previewEvents, extra);
      if (count != null) {
        showStatus(`Exported ${count} files`);
      }
    } catch (e) {
      showStatus(`Export failed: ${e}`);
    }
  }

  async function handleExportCsx() {
    if (!csxScript) {
      showStatus("No content to generate CSX from");
      return;
    }
    try {
      const path = await exportCsx(csxScript, project.data.meta.name);
      if (path) {
        showStatus(`CSX saved to ${path}`);
      }
    } catch (e) {
      showStatus(`CSX export failed: ${e}`);
    }
  }
</script>

<div class="h-screen flex flex-col bg-bg-app text-text-default">
  <!-- Header -->
  <header class="flex items-center justify-between px-3 py-1.5 bg-bg-surface border-b border-border-subtle">
    <div class="flex items-center gap-2.5">
      <span class="text-sm font-semibold text-text-bright tracking-tight">SkillForge</span>
      <div class="w-px h-4 bg-border-subtle"></div>
      <label class="flex items-center gap-1">
        <span class="text-[11px] text-text-faint uppercase tracking-wider">Project</span>
        <input
          type="text"
          class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright w-36 focus:border-accent focus:outline-none"
          bind:value={project.data.meta.displayName}
          placeholder="Project Name"
        />
      </label>
      <div class="w-px h-4 bg-border-subtle"></div>
      <div class="flex items-center gap-0.5">
        <button onclick={handleOpen} class="px-2 py-1 text-xs text-text-muted hover:text-text-default hover:bg-bg-elevated rounded-sm transition-colors">Open</button>
        <button onclick={handleSave} class="px-2 py-1 text-xs text-text-muted hover:text-text-default hover:bg-bg-elevated rounded-sm transition-colors">Save</button>
        <button onclick={handleExport} class="px-2 py-1 text-xs text-accent hover:bg-accent/10 rounded-sm transition-colors">Export</button>
        <button onclick={handleExportCsx} class="px-2 py-1 text-xs text-gold hover:bg-gold/10 rounded-sm transition-colors">Export CSX</button>
      </div>
      {#if statusMsg}
        <span class="text-xs text-success">{statusMsg}</span>
      {/if}
    </div>
  </header>

  <!-- Main content: 3-column layout -->
  <div class="flex flex-1 min-h-0">
    <!-- Left: Project Browser -->
    <aside class="w-48 flex flex-col border-r border-border-subtle bg-bg-surface shrink-0 min-h-0">
      <!-- Skills section -->
      <div class="border-b border-border-subtle">
        <div class="flex items-center justify-between px-2 py-1">
          <span class="text-[11px] text-text-faint uppercase tracking-wider">Skills</span>
          <div class="flex gap-0.5">
            <button onclick={() => addSkill(false)} class="text-text-muted hover:text-accent text-[10px] px-1" title="Add active skill">+A</button>
            <button onclick={() => addSkill(true)} class="text-text-muted hover:text-accent text-[10px] px-1" title="Add passive skill">+P</button>
          </div>
        </div>
        {#each project.data.skills as sp, i}
          <button
            class="w-full text-left px-2 py-1 text-xs truncate transition-colors {selected?.type === 'skill' && selected.index === i ? 'bg-bg-elevated text-text-bright' : 'text-text-muted hover:text-text-default hover:bg-bg-elevated/50'}"
            onclick={() => { selected = { type: 'skill', index: i }; activeTab = sp.skill.type === 'passive' ? 'passive' : 'csv'; }}
          >
            <span class="text-[10px] font-mono text-text-faint mr-1">{sp.skill.type === 'passive' ? 'P' : 'A'}</span>{sp.meta.displayName || sp.meta.name}
          </button>
        {/each}
      </div>

      <!-- Buffs section -->
      <div class="border-b border-border-subtle">
        <div class="flex items-center justify-between px-2 py-1">
          <span class="text-[11px] text-text-faint uppercase tracking-wider">Buffs</span>
          <button onclick={addBuff} class="text-text-muted hover:text-accent text-xs px-1" title="Add buff">+</button>
        </div>
        {#each project.data.buffs as bp, i}
          <button
            class="w-full text-left px-2 py-1 text-xs truncate transition-colors {selected?.type === 'buff' && selected.index === i ? 'bg-bg-elevated text-text-bright' : 'text-text-muted hover:text-text-default hover:bg-bg-elevated/50'}"
            onclick={() => (selected = { type: 'buff', index: i })}
          >
            {bp.meta.displayName || bp.meta.name}
          </button>
        {/each}
      </div>

      <!-- Trees section -->
      <div>
        <div class="flex items-center justify-between px-2 py-1">
          <span class="text-[11px] text-text-faint uppercase tracking-wider">Trees</span>
          <button onclick={addTree} class="text-text-muted hover:text-accent text-xs px-1" title="Add tree">+</button>
        </div>
        {#each project.data.trees as tp, i}
          <button
            class="w-full text-left px-2 py-1 text-xs truncate transition-colors {selected?.type === 'tree' && selected.index === i ? 'bg-bg-elevated text-text-bright' : 'text-text-muted hover:text-text-default hover:bg-bg-elevated/50'}"
            onclick={() => (selected = { type: 'tree', index: i })}
          >
            {tp.meta.displayName || tp.meta.name}
          </button>
        {/each}
      </div>
    </aside>

    <!-- Center: Editor -->
    <div class="flex-1 flex flex-col border-r border-border-subtle min-h-0">
      {#if selected?.type === "skill" && project.data.skills[selected.index]}
        {@const sp = project.data.skills[selected.index]}
        <!-- Skill editor header -->
        <div class="flex items-center gap-2 px-3 py-1.5 bg-bg-surface border-b border-border-subtle shrink-0">
          <label class="flex items-center gap-1">
            <span class="text-[11px] text-text-faint uppercase tracking-wider">ID</span>
            <input
              type="text"
              class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright w-36 focus:border-accent focus:outline-none font-mono"
              bind:value={sp.meta.name}
              placeholder="skill_internal_name"
            />
          </label>
          <label class="flex items-center gap-1">
            <span class="text-[11px] text-text-faint uppercase tracking-wider">Name</span>
            <input
              type="text"
              class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright w-36 focus:border-accent focus:outline-none"
              bind:value={sp.meta.displayName}
              placeholder="Display Name"
            />
          </label>
          {#if sp.skill.type === "active"}
            <label class="flex items-center gap-1">
              <span class="text-[11px] text-text-faint uppercase tracking-wider">Parent</span>
              <select
                bind:value={sp.skill.skillParent}
                class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright focus:border-accent focus:outline-none"
              >
                <option value="o_skill">o_skill (Generic)</option>
                <option value="o_skill_pyromancy">o_skill_pyromancy (Fire)</option>
                <option value="o_skill_geomancy">o_skill_geomancy (Earth)</option>
                <option value="o_skill_electromancy">o_skill_electromancy (Lightning)</option>
                <option value="o_skill_arcanistics">o_skill_arcanistics (Arcane)</option>
                <option value="o_skill_swords">o_skill_swords (Swords)</option>
              </select>
            </label>
            <label class="flex items-center gap-1 shrink-0">
              <span class="text-[11px] text-text-faint uppercase tracking-wider">Sprite</span>
              <input
                type="text"
                bind:value={sp.skill.spriteName}
                class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright w-32 focus:border-accent focus:outline-none font-mono"
                placeholder="s_skill_name"
              />
            </label>
          {:else}
            <span class="text-[11px] text-text-faint bg-bg-inset px-1.5 py-0.5 rounded-sm">Passive</span>
            <label class="flex items-center gap-1 shrink-0">
              <span class="text-[11px] text-text-faint uppercase tracking-wider">Sprite</span>
              <input
                type="text"
                bind:value={sp.skill.spriteName}
                class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright w-32 focus:border-accent focus:outline-none font-mono"
                placeholder="s_skill_name"
              />
            </label>
          {/if}
          <button onclick={() => removeItem('skill', selected!.index)} class="ml-auto text-danger text-xs hover:bg-danger/10 px-1.5 py-0.5 rounded-sm" title="Remove skill">×</button>
        </div>

        <!-- Skill tabs -->
        <nav class="flex border-b border-border-subtle bg-bg-surface shrink-0">
          {#each (sp.skill.type === "active" ? ["csv", "formulas", "spell", "unlock"] : ["passive", "unlock"]) as tab}
            <button
              class="px-3 py-1.5 text-xs transition-colors {activeTab === tab
                ? 'text-text-bright border-b border-accent bg-bg-elevated'
                : 'text-text-muted hover:text-text-default'}"
              onclick={() => (activeTab = tab as typeof activeTab)}
            >
              {tab === "csv" ? "CSV Params" : tab === "formulas" ? "Formulas" : tab === "spell" ? "Spell" : tab === "passive" ? "Passive" : "Unlock"}
            </button>
          {/each}
        </nav>

        <!-- Tab content -->
        <div class="flex-1 overflow-y-auto p-3 touch-scroll min-h-0">
          {#if activeTab === "csv" && sp.skill.type === "active"}
            <CsvForm bind:csv={sp.skill.csv} />
          {:else if activeTab === "formulas" && sp.skill.type === "active"}
            <FormulaEditor bind:formulas={sp.skill.formulas} />
          {:else if activeTab === "spell" && sp.skill.type === "active"}
            <SpellForm bind:spell={sp.skill.spell} />
          {:else if activeTab === "passive" && sp.skill.type === "passive"}
            <PassiveForm bind:skill={sp.skill} />
          {:else if activeTab === "unlock"}
            <UnlockForm bind:unlock={sp.skill.unlock} />
          {/if}
        </div>

      {:else if selected?.type === "buff" && project.data.buffs[selected.index]}
        {@const bp = project.data.buffs[selected.index]}
        <!-- Buff editor header -->
        <div class="flex items-center gap-2 px-3 py-1.5 bg-bg-surface border-b border-border-subtle shrink-0">
          <label class="flex items-center gap-1">
            <span class="text-[11px] text-text-faint uppercase tracking-wider">ID</span>
            <input
              type="text"
              class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright w-36 focus:border-accent focus:outline-none font-mono"
              bind:value={bp.meta.name}
              placeholder="buff_internal_name"
            />
          </label>
          <label class="flex items-center gap-1">
            <span class="text-[11px] text-text-faint uppercase tracking-wider">Name</span>
            <input
              type="text"
              class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright w-36 focus:border-accent focus:outline-none"
              bind:value={bp.meta.displayName}
              placeholder="Display Name"
            />
          </label>
          <label class="flex items-center gap-1">
            <span class="text-[11px] text-text-faint uppercase tracking-wider">Parent</span>
            <select
              bind:value={bp.buff.buffParent}
              class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright focus:border-accent focus:outline-none"
            >
              <option value="o_buff">o_buff (Generic)</option>
              <option value="o_physical_buff">Physical</option>
              <option value="o_magical_buff">Magical</option>
              <option value="o_mental_buff">Mental</option>
              <option value="o_invisible_buff">Invisible</option>
              <option value="o_buff_stage">Staged</option>
              <option value="o_buff_stance">Stance</option>
              <option value="o_buff_maneuver">Maneuver</option>
              <option value="o_buff_maneuver_stage">Maneuver Staged</option>
              <option value="o_debuff">Debuff</option>
              <option value="o_influence_debuff">Influence Debuff</option>
            </select>
          </label>
          <label class="flex items-center gap-1 shrink-0">
            <span class="text-[11px] text-text-faint uppercase tracking-wider">Sprite</span>
            <input
              type="text"
              bind:value={bp.buff.spriteName}
              class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright w-32 focus:border-accent focus:outline-none font-mono"
              placeholder="s_b_name"
            />
          </label>
          <button onclick={() => removeItem('buff', selected!.index)} class="ml-auto text-danger text-xs hover:bg-danger/10 px-1.5 py-0.5 rounded-sm" title="Remove buff">×</button>
        </div>
        <div class="flex-1 overflow-y-auto p-3 touch-scroll min-h-0">
          <BuffForm bind:buff={bp.buff} />
        </div>

      {:else if selected?.type === "tree" && project.data.trees[selected.index]}
        {@const tp = project.data.trees[selected.index]}
        <!-- Tree editor header -->
        <div class="flex items-center gap-2 px-3 py-1.5 bg-bg-surface border-b border-border-subtle shrink-0">
          <label class="flex items-center gap-1">
            <span class="text-[11px] text-text-faint uppercase tracking-wider">ID</span>
            <input
              type="text"
              class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright w-36 focus:border-accent focus:outline-none font-mono"
              bind:value={tp.meta.name}
              placeholder="tree_internal_name"
            />
          </label>
          <label class="flex items-center gap-1">
            <span class="text-[11px] text-text-faint uppercase tracking-wider">Name</span>
            <input
              type="text"
              class="bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright w-36 focus:border-accent focus:outline-none"
              bind:value={tp.meta.displayName}
              placeholder="Display Name"
            />
          </label>
          <button onclick={() => removeItem('tree', selected!.index)} class="ml-auto text-danger text-xs hover:bg-danger/10 px-1.5 py-0.5 rounded-sm" title="Remove tree">×</button>
        </div>
        <div class="flex-1 overflow-y-auto p-3 touch-scroll min-h-0">
          <SkillTreeEditor bind:data={project.data.trees[selected.index]} />
        </div>

      {:else}
        <!-- Empty state -->
        <div class="flex-1 flex items-center justify-center">
          <div class="text-center">
            <p class="text-sm text-text-muted mb-2">No item selected</p>
            <p class="text-xs text-text-faint">Add a skill, buff, or tree from the sidebar</p>
          </div>
        </div>
      {/if}
    </div>

    <!-- Right: GML Preview -->
    <div class="w-[40%] flex flex-col min-h-0">
      <div class="flex items-center justify-between px-3 py-1 bg-bg-surface border-b border-border-subtle shrink-0">
        <span class="text-[11px] text-text-faint uppercase tracking-wider">Output</span>
        <span class="text-[11px] text-text-faint">{previewEvents.length} files</span>
      </div>
      <GmlPreview events={previewEvents} />
    </div>
  </div>
</div>
