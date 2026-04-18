<script lang="ts">
  import HookCanvas from '$lib/components/HookCanvas.svelte';
  import { astToGraph } from '$lib/graph';
  import type { CanvasGraph } from '$lib/graph';
  import type { GmlBlock, GmlStmt } from '$lib/codegen/gml-ast';

  // Auto-discover all JSON fixtures via Vite glob (relative path from this file)
  const modules = import.meta.glob('../../../lib/data/fixtures/*.json', {
    eager: true,
  }) as Record<string, { default: GmlBlock }>;

  // ── Category definitions ──
  const CATEGORIES: Record<string, string[]> = {
    'complex': [
      'care_blade_Other_17',
      'baptism_of_fire_Other_16',
      'pyromania_Other_16',
      'stamina_training_Other_13',
      'cut_wave_Other_10',
      'advance_Alarm_0',
    ],
    'medium': [
      'gloat_Other_20',
    ],
    'small': [
      'fencer_stance_Other_21',
      'keeping_distance_Other_19',
      'cut_wave_birth_Other_10',
      'fencer_stance_Alarm_2',
      'sharpened_edge_Other_15',
      'safe_distance_Other_16',
      'fencer_stance_Other_15',
    ],
    'tiny': [
      'cleave_Other_13',
      'advance_Other_13',
      'keeping_distance_Other_11',
      'keeping_distance_Other_13',
      'sharpened_edge_Create_0',
      'sharpened_edge_Other_10',
      'excess_heat_Other_16',
      'fencer_stance_Other_14',
      'cut_wave_Destroy_0',
      'gloat_Other_19',
    ],
  };

  // Build short-name → category lookup
  const nameToCategory = new Map<string, string>();
  for (const [cat, names] of Object.entries(CATEGORIES)) {
    for (const n of names) nameToCategory.set(n, cat);
  }

  // Parse module paths into fixture entries
  interface FixtureEntry {
    shortName: string;
    category: string;
    ast: GmlBlock;
    label: string;
  }

  const fixtures: FixtureEntry[] = Object.entries(modules)
    .map(([path, mod]) => {
      // path: /src/lib/data/fixtures/gml_Object_o_xxx.json
      const filename = path.split('/').pop()!.replace('.json', '');
      // Extract short name: strip "gml_Object_o_" prefix, and common prefixes
      let shortName = filename
        .replace('gml_Object_o_', '')
        .replace('pass_skill_', '')
        .replace('skill_', '')
        .replace('b_', '');
      const category = nameToCategory.get(shortName) ?? 'macro';
      return {
        shortName,
        category,
        ast: mod.default,
        label: `[${category}] ${shortName}`,
      };
    })
    .sort((a, b) => {
      // Sort: complex > medium > small > tiny > macro
      const order = ['complex', 'medium', 'small', 'tiny', 'macro'];
      const diff = order.indexOf(a.category) - order.indexOf(b.category);
      if (diff !== 0) return diff;
      return a.shortName.localeCompare(b.shortName);
    });

  let selectedIdx = $state(0);
  let filterCategory = $state('all');

  const filtered = $derived(
    filterCategory === 'all'
      ? fixtures
      : fixtures.filter((f) => f.category === filterCategory),
  );

  const current = $derived(filtered[selectedIdx] ?? fixtures[0]);

  let graph: CanvasGraph = $derived.by(() => {
    return astToGraph(current.ast.children as GmlStmt[]);
  });

  // Category counts for filter buttons
  const categoryCounts = $derived.by(() => {
    const counts: Record<string, number> = {};
    for (const f of fixtures) counts[f.category] = (counts[f.category] ?? 0) + 1;
    return counts;
  });

  function handleCategoryClick(cat: string) {
    filterCategory = cat;
    selectedIdx = 0;
  }
</script>

<div class="dev-page">
  <header>
    <h1>Canvas Dev</h1>
    <div class="filters">
      <button class:active={filterCategory === 'all'} onclick={() => handleCategoryClick('all')}>
        all ({fixtures.length})
      </button>
      {#each Object.keys(CATEGORIES) as cat}
        <button
          class:active={filterCategory === cat}
          onclick={() => handleCategoryClick(cat)}
        >
          {cat} ({categoryCounts[cat] ?? 0})
        </button>
      {/each}
    </div>
    <select bind:value={selectedIdx}>
      {#each filtered as entry, i}
        <option value={i}>{entry.label}</option>
      {/each}
    </select>
    <span class="stats">
      {graph.nodes.length} nodes · {graph.edges.length} edges
    </span>
  </header>

  <div class="canvas-container">
    <HookCanvas {graph} />
  </div>
</div>

<style>
  .dev-page {
    display: flex;
    flex-direction: column;
    height: 100vh;
    background: var(--color-bg-app);
    color: var(--color-text-default);
  }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 16px;
    background: var(--color-bg-surface);
    border-bottom: 1px solid var(--color-border-subtle);
    flex-wrap: wrap;
  }
  h1 {
    font-size: 14px;
    font-weight: 600;
    margin: 0;
    color: var(--color-text-bright);
  }
  .filters {
    display: flex;
    gap: 4px;
  }
  .filters button {
    background: var(--color-bg-elevated);
    color: var(--color-text-muted);
    border: 1px solid var(--color-border-subtle);
    border-radius: 4px;
    padding: 2px 8px;
    font-size: 11px;
    font-family: var(--font-mono);
    cursor: pointer;
  }
  .filters button.active {
    background: var(--color-bg-inset);
    color: var(--color-text-bright);
    border-color: var(--color-border-strong);
  }
  select {
    background: var(--color-bg-elevated);
    color: var(--color-text-default);
    border: 1px solid var(--color-border-subtle);
    border-radius: 4px;
    padding: 4px 8px;
    font-size: 12px;
    font-family: var(--font-mono);
    max-width: 400px;
  }
  .stats {
    font-size: 11px;
    color: var(--color-text-muted);
    font-family: var(--font-mono);
  }
  .canvas-container {
    flex: 1;
    min-height: 0;
  }
</style>
