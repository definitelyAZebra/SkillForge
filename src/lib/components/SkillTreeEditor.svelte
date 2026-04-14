<script lang="ts">
  import type { SkillTreeProject, SkillTreeNode, SkillTreeDep, TreeParentCategory } from "$lib/schema";
  import { activeCategories, allExistingSkills } from "$lib/data";
  import type { DatamineCategory } from "$lib/data";

  let { data = $bindable() }: { data: SkillTreeProject } = $props();

  const inp = "bg-bg-inset border border-border-subtle rounded-sm px-1.5 py-0.5 text-xs text-text-bright focus:border-accent focus:outline-none";
  const lbl = "w-24 text-xs text-text-muted shrink-0";
  const btnSm = "px-2 py-0.5 text-xs rounded-sm transition-colors";

  // ── Skill search ────────────────────────────────────────

  let searchQuery = $state("");
  let showDropdown = $state(false);

  const filteredSkills = $derived.by(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    return allExistingSkills
      .filter((s) =>
        s.objectName.toLowerCase().includes(q)
        || s.displayName.en.toLowerCase().includes(q)
        || s.displayName.zh.includes(q),
      )
      .slice(0, 20);
  });

  // ── Helpers ─────────────────────────────────────────────

  function addExistingSkill(objectName: string, varName: string) {
    const node: SkillTreeNode = {
      ref: { type: "existing", objectName },
      varName: varName || `_skill_${data.tree.nodes.length}`,
    };
    data.tree.nodes = [...data.tree.nodes, node];
    searchQuery = "";
    showDropdown = false;
  }

  function addProjectSkill() {
    const node: SkillTreeNode = {
      ref: { type: "project", skillName: "" },
      varName: `_skill_${data.tree.nodes.length}`,
    };
    data.tree.nodes = [...data.tree.nodes, node];
  }

  function removeNode(index: number) {
    // Remove node and fix dependency indices
    data.tree.nodes = data.tree.nodes.filter((_, i) => i !== index);
    data.tree.dependencies = data.tree.dependencies
      .filter((d) => d.from !== index && d.to !== index)
      .map((d) => ({
        from: d.from > index ? d.from - 1 : d.from,
        to: d.to > index ? d.to - 1 : d.to,
      }));
  }

  function addDependency() {
    if (data.tree.nodes.length < 2) return;
    data.tree.dependencies = [
      ...data.tree.dependencies,
      { from: 0, to: 1 },
    ];
  }

  function removeDep(index: number) {
    data.tree.dependencies = data.tree.dependencies.filter((_, i) => i !== index);
  }

  function nodeLabel(node: SkillTreeNode, idx: number): string {
    if (node.ref.type === "existing") {
      const objName = node.ref.objectName;
      const skill = allExistingSkills.find((s) => s.objectName === objName);
      return skill ? `${skill.displayName.en} (${skill.displayName.zh})` : objName;
    }
    return node.ref.skillName || `(project skill #${idx})`;
  }

  // Category list for reference
  const categoryGroups = $derived.by(() => {
    const groups: Record<string, DatamineCategory[]> = { weapon: [], magic: [], utility: [] };
    for (const cat of activeCategories) {
      if (cat.parentGroup in groups) {
        groups[cat.parentGroup].push(cat);
      }
    }
    return groups;
  });
</script>

<div class="flex flex-col gap-3">
  <!-- Meta -->
  <fieldset class="border border-border-subtle rounded-sm overflow-hidden">
    <legend class="text-[11px] text-text-faint uppercase tracking-wider px-1.5 ml-2">Tree Info</legend>
    <div class="flex flex-col gap-2 p-2.5">
      <div class="flex items-center gap-2">
        <span class={lbl}>Name</span>
        <input type="text" class="{inp} flex-1" bind:value={data.meta.name} placeholder="my_weapon_tree" />
      </div>
      <div class="flex items-center gap-2">
        <span class={lbl}>Display Name</span>
        <input type="text" class="{inp} flex-1" bind:value={data.meta.displayName} placeholder="My Weapons" />
      </div>
      <div class="flex items-center gap-2">
        <span class={lbl}>Parent</span>
        <select class="{inp} flex-1" bind:value={data.tree.parentCategory}>
          <option value="weapon">Weapon</option>
          <option value="utility">Utility</option>
        </select>
      </div>
      <div class="flex items-center gap-2">
        <span class={lbl}>Branch Sprite</span>
        <input type="text" class="{inp} flex-1 font-mono" bind:value={data.tree.branchSprite} placeholder="s_skill_branch_xxx (optional)" />
      </div>
    </div>
  </fieldset>

  <!-- Nodes -->
  <fieldset class="border border-border-subtle rounded-sm overflow-hidden">
    <legend class="text-[11px] text-text-faint uppercase tracking-wider px-1.5 ml-2">
      Skill Nodes ({data.tree.nodes.length})
    </legend>
    <div class="flex flex-col gap-1.5 p-2.5">
      {#each data.tree.nodes as node, i}
        <div class="flex items-center gap-1.5 bg-bg-elevated rounded-sm p-1.5">
          <span class="text-[10px] text-text-faint w-4 text-right shrink-0">{i}</span>

          {#if node.ref.type === "existing"}
            <span class="text-xs text-accent truncate flex-1" title={node.ref.objectName}>
              {nodeLabel(node, i)}
            </span>
          {:else}
            <input
              type="text"
              class="{inp} flex-1 font-mono"
              bind:value={node.ref.skillName}
              placeholder="project_skill_name"
            />
          {/if}

          <input
            type="text"
            class="{inp} w-24 font-mono"
            bind:value={node.varName}
            placeholder="_varName"
          />

          <button
            class="{btnSm} text-text-faint hover:text-danger hover:bg-danger/10"
            onclick={() => removeNode(i)}
            title="Remove node"
          >✕</button>
        </div>
      {/each}

      <!-- Add node controls -->
      <div class="flex items-center gap-1.5 mt-1">
        <div class="relative flex-1">
          <input
            type="text"
            class="{inp} w-full"
            bind:value={searchQuery}
            placeholder="Search existing skills..."
            onfocus={() => (showDropdown = true)}
            onblur={() => setTimeout(() => (showDropdown = false), 200)}
          />
          {#if showDropdown && filteredSkills.length > 0}
            <div class="absolute z-10 top-full left-0 right-0 mt-0.5 bg-bg-elevated border border-border-subtle rounded-sm shadow-lg max-h-40 overflow-y-auto touch-scroll">
              {#each filteredSkills as skill}
                <button
                  class="w-full text-left px-2 py-1 text-xs hover:bg-bg-inset transition-colors flex items-center gap-2"
                  onmousedown={() => addExistingSkill(skill.objectName, skill.varName)}
                >
                  <span class="text-text-bright truncate">{skill.displayName.en}</span>
                  <span class="text-text-faint text-[10px] truncate">{skill.displayName.zh}</span>
                  <span class="text-text-faint text-[10px] font-mono ml-auto shrink-0">{skill.objectName}</span>
                </button>
              {/each}
            </div>
          {/if}
        </div>
        <button
          class="{btnSm} text-accent hover:bg-accent/10 border border-accent/30 shrink-0"
          onclick={addProjectSkill}
        >+ Project Skill</button>
      </div>
    </div>
  </fieldset>

  <!-- Dependencies -->
  <fieldset class="border border-border-subtle rounded-sm overflow-hidden">
    <legend class="text-[11px] text-text-faint uppercase tracking-wider px-1.5 ml-2">
      Dependencies ({data.tree.dependencies.length})
    </legend>
    <div class="flex flex-col gap-1.5 p-2.5">
      {#each data.tree.dependencies as dep, i}
        <div class="flex items-center gap-1.5">
          <select class="{inp} flex-1" bind:value={dep.from}>
            {#each data.tree.nodes as node, ni}
              <option value={ni}>{ni}: {nodeLabel(node, ni)}</option>
            {/each}
          </select>
          <span class="text-text-faint text-xs">→</span>
          <select class="{inp} flex-1" bind:value={dep.to}>
            {#each data.tree.nodes as node, ni}
              <option value={ni}>{ni}: {nodeLabel(node, ni)}</option>
            {/each}
          </select>
          <button
            class="{btnSm} text-text-faint hover:text-danger hover:bg-danger/10"
            onclick={() => removeDep(i)}
          >✕</button>
        </div>
      {/each}
      <button
        class="{btnSm} text-text-muted hover:text-text-default hover:bg-bg-elevated self-start border border-border-subtle"
        onclick={addDependency}
        disabled={data.tree.nodes.length < 2}
      >+ Add Dependency</button>
    </div>
  </fieldset>

  <!-- Reference: existing trees -->
  <details class="border border-border-subtle rounded-sm overflow-hidden">
    <summary class="text-[11px] text-text-faint uppercase tracking-wider px-3 py-1.5 cursor-pointer hover:bg-bg-elevated select-none">
      Reference: Existing Trees ({activeCategories.length})
    </summary>
    <div class="p-2.5 max-h-60 overflow-y-auto touch-scroll">
      {#each Object.entries(categoryGroups) as [group, cats]}
        <div class="mb-2">
          <span class="text-[10px] text-text-faint uppercase">{group}</span>
          <div class="flex flex-wrap gap-1 mt-0.5">
            {#each cats as cat}
              <span
                class="px-1.5 py-0.5 text-[10px] bg-bg-inset rounded-sm text-text-muted"
                title="{cat.objectName}: {cat.nodes.length} skills"
              >{cat.displayName} ({cat.nodes.length})</span>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </details>
</div>
