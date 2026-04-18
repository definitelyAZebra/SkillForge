<script lang="ts">
  import { BlockView } from '$lib/components/block-view';
  import type { GmlBlock, GmlStmt } from '$lib/codegen/gml-ast';

  // Auto-discover all JSON fixtures
  const modules = import.meta.glob('../../../lib/data/fixtures/*.json', {
    eager: true,
  }) as Record<string, { default: GmlBlock }>;

  const CATEGORIES: Record<string, string[]> = {
    complex: [
      'care_blade_Other_17',
      'baptism_of_fire_Other_16',
      'pyromania_Other_16',
      'stamina_training_Other_13',
      'cut_wave_Other_10',
      'advance_Alarm_0',
    ],
    semantic: [
      'advance_Alarm_0_semantic',
      'cut_wave_Other_10_semantic',
    ],
    medium: ['gloat_Other_20'],
    small: [
      'fencer_stance_Other_21',
      'keeping_distance_Other_19',
      'cut_wave_birth_Other_10',
      'fencer_stance_Alarm_2',
      'sharpened_edge_Other_15',
      'safe_distance_Other_16',
      'fencer_stance_Other_15',
    ],
    tiny: [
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

  const nameToCategory = new Map<string, string>();
  for (const [cat, names] of Object.entries(CATEGORIES)) {
    for (const n of names) nameToCategory.set(n, cat);
  }

  interface FixtureEntry {
    shortName: string;
    category: string;
    stmts: readonly GmlStmt[];
    label: string;
    stmtCount: number;
  }

  function countStmts(stmts: readonly GmlStmt[]): number {
    let count = 0;
    for (const s of stmts) {
      count++;
      if (s.t === 'block') count += countStmts(s.children) - 1;
      else if (s.t === 'if') {
        count += countStmts(s.then.children);
        if (s.else) count += countStmts(s.else.children);
      } else if (s.t === 'with') count += countStmts(s.body.children);
      else if (s.t === 'for') count += countStmts(s.body.children);
      else if (s.t === 'while') count += countStmts(s.body.children);
      else if (s.t === 'repeat') count += countStmts(s.body.children);
      else if (s.t === 'do_until') count += countStmts(s.body.children);
      else if (s.t === 'switch') {
        for (const c of s.cases) count += countStmts(c.body);
      } else if (s.t === 'macro_call' && 'children' in s && Array.isArray(s.children)) {
        count += countStmts(s.children);
      }
    }
    return count;
  }

  const fixtures: FixtureEntry[] = Object.entries(modules)
    .map(([path, mod]) => {
      const filename = path.split('/').pop()!.replace('.json', '');
      let shortName = filename
        .replace('gml_Object_o_', '')
        .replace('pass_skill_', '')
        .replace('skill_', '')
        .replace('b_', '');
      const category = nameToCategory.get(shortName) ?? 'macro';
      const stmts = mod.default.children as GmlStmt[];
      return {
        shortName,
        category,
        stmts,
        label: `[${category}] ${shortName}`,
        stmtCount: countStmts(stmts),
      };
    })
    .sort((a, b) => {
      const order = ['semantic', 'complex', 'medium', 'small', 'tiny', 'macro'];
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
    <h1>Block View</h1>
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
      {current.stmtCount} stmts
    </span>
  </header>

  <div class="view-container">
    <div class="block-scroll">
      <BlockView stmts={current.stmts} />
    </div>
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
    flex-shrink: 0;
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
    cursor: pointer;
    transition: all 0.1s;
  }
  .filters button:hover {
    background: var(--color-bg-inset);
    color: var(--color-text-default);
  }
  .filters button.active {
    background: var(--color-accent);
    color: #fff;
    border-color: var(--color-accent);
  }
  select {
    background: var(--color-bg-elevated);
    color: var(--color-text-default);
    border: 1px solid var(--color-border-subtle);
    border-radius: 4px;
    padding: 2px 8px;
    font-size: 12px;
    min-width: 200px;
  }
  .stats {
    font-size: 11px;
    color: var(--color-text-muted);
    font-family: var(--font-mono);
  }

  .view-container {
    flex: 1;
    overflow: hidden;
  }
  .block-scroll {
    height: 100%;
    overflow-y: auto;
    padding: 0;
  }
</style>
