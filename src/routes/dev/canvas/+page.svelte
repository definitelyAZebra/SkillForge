<script lang="ts">
  import HookCanvas from '$lib/components/HookCanvas.svelte';
  import { astToGraph } from '$lib/graph';
  import type { GmlBlock, GmlStmt } from '$lib/codegen/gml-ast';

  // All 5 fixtures — Vite handles JSON imports
  import baptism from '$lib/data/fixtures/gml_Object_o_pass_skill_baptism_of_fire_Other_16.json';
  import excess from '$lib/data/fixtures/gml_Object_o_pass_skill_excess_heat_Other_16.json';
  import pyromania from '$lib/data/fixtures/gml_Object_o_pass_skill_pyromania_Other_16.json';
  import safe from '$lib/data/fixtures/gml_Object_o_pass_skill_safe_distance_Other_16.json';
  import barrage from '$lib/data/fixtures/gml_Object_o_skill_fire_barrage_Other_17.json';

  const fixtures: Record<string, GmlBlock> = {
    'baptism_of_fire (Other_16)': baptism as unknown as GmlBlock,
    'excess_heat (Other_16)': excess as unknown as GmlBlock,
    'pyromania (Other_16)': pyromania as unknown as GmlBlock,
    'safe_distance (Other_16)': safe as unknown as GmlBlock,
    'fire_barrage (Other_17)': barrage as unknown as GmlBlock,
  };

  let selected = $state('safe_distance (Other_16)');

  let graph = $derived.by(() => {
    const ast = fixtures[selected];
    return astToGraph(ast.children as GmlStmt[]);
  });
</script>

<div class="dev-page">
  <header>
    <h1>Canvas Dev</h1>
    <select bind:value={selected}>
      {#each Object.keys(fixtures) as name}
        <option value={name}>{name}</option>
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
  }
  h1 {
    font-size: 14px;
    font-weight: 600;
    margin: 0;
    color: var(--color-text-bright);
  }
  select {
    background: var(--color-bg-elevated);
    color: var(--color-text-default);
    border: 1px solid var(--color-border-subtle);
    border-radius: 4px;
    padding: 4px 8px;
    font-size: 12px;
    font-family: var(--font-mono);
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
