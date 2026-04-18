<script lang="ts">
  import type { SkillTree } from "$lib/schema/entity";
  import { getEntities, selectEntity } from "$lib/stores/project.svelte";

  interface Props {
    tree: SkillTree;
  }
  let { tree }: Props = $props();

  const entities = $derived(getEntities());

  // ── Layout constants ──
  const NODE_W = 120;
  const NODE_H = 40;
  const PADDING = 40;

  // ── Computed positions ──
  // Datamine coords are tile-based; normalize to 0-origin, then scale to pixel space
  const SCALE_X = 3.0;
  const SCALE_Y = 2.0;

  const nodePositions = $derived.by(() => {
    if (tree.nodes.length === 0) return [];
    const minX = Math.min(...tree.nodes.map((n) => n.x));
    const minY = Math.min(...tree.nodes.map((n) => n.y));
    return tree.nodes.map((n) => ({
      x: (n.x - minX) * SCALE_X + PADDING,
      y: (n.y - minY) * SCALE_Y + PADDING,
    }));
  });

  const svgWidth = $derived(
    Math.max(...nodePositions.map((p) => p.x + NODE_W)) + PADDING
  );
  const svgHeight = $derived(
    Math.max(...nodePositions.map((p) => p.y + NODE_H)) + PADDING
  );

  // ── Hover state ──
  let hoveredNode = $state<number | null>(null);

  // ── Find matching entity index for a tree node ──
  function findEntityIdx(objectName: string): number {
    // Tree nodes use _ico suffix for skills; try stripping it
    const baseName = objectName.replace(/_ico$/, "");
    return entities.findIndex(
      (e) => e.objectName === objectName || e.objectName === baseName
    );
  }

  function handleNodeClick(nodeIdx: number) {
    const node = tree.nodes[nodeIdx];
    const entityIdx = findEntityIdx(node.object);
    if (entityIdx >= 0) {
      selectEntity(entityIdx);
    }
  }

  /** Edge kind → stroke color */
  function edgeColor(kind: "and" | "or"): string {
    return kind === "and" ? "var(--color-text-faint)" : "var(--color-gold)";
  }

  /** Tier index for a node (for tier badge coloring) */
  function nodeTierIdx(nodeIdx: number): number {
    const obj = tree.nodes[nodeIdx].object;
    for (let i = 0; i < tree.tiers.length; i++) {
      if (tree.tiers[i].skills.includes(obj)) return i;
    }
    return -1;
  }

  const TIER_COLORS = [
    "#5fa070", // T1 green
    "#6a9cc0", // T2 blue
    "#a07aca", // T3 purple
    "#ca7a6a", // T4 red
    "#caa05a", // T5 gold
  ];
</script>

<div class="tree-canvas-wrap">
  <div class="tree-header">
    <span class="tree-title">🌳 {tree.displayText}</span>
    <span class="tree-meta">{tree.metacategory} · {tree.nodes.length} nodes · {tree.tiers.length} tiers</span>
  </div>

  <div class="canvas-scroll">
    <svg
      width={svgWidth}
      height={svgHeight}
      class="tree-svg"
    >
      <!-- Edges -->
      {#each tree.edges as edge}
        {@const from = nodePositions[edge.from]}
        {@const to = nodePositions[edge.to]}
        <line
          x1={from.x + NODE_W / 2}
          y1={from.y + NODE_H}
          x2={to.x + NODE_W / 2}
          y2={to.y}
          stroke={edgeColor(edge.kind)}
          stroke-width="1.5"
          stroke-dasharray={edge.kind === "or" ? "4 3" : "none"}
        />
      {/each}

      <!-- Nodes -->
      {#each tree.nodes as node, idx}
        {@const pos = nodePositions[idx]}
        {@const tier = nodeTierIdx(idx)}
        {@const isHovered = hoveredNode === idx}
        {@const hasEntity = findEntityIdx(node.object) >= 0}
        <g
          class="node-group"
          transform="translate({pos.x}, {pos.y})"
          role="button"
          tabindex="0"
          onmouseenter={() => { hoveredNode = idx; }}
          onmouseleave={() => { hoveredNode = null; }}
          onclick={() => handleNodeClick(idx)}
          onkeydown={(e) => { if (e.key === "Enter") handleNodeClick(idx); }}
        >
          <!-- Node background -->
          <rect
            width={NODE_W}
            height={NODE_H}
            rx="6"
            fill={isHovered ? "var(--color-bg-inset)" : "var(--color-bg-surface)"}
            stroke={tier >= 0 ? TIER_COLORS[tier % TIER_COLORS.length] : "var(--color-border-default)"}
            stroke-width={isHovered ? "2" : "1.5"}
          />

          <!-- Skill name -->
          <text
            x={NODE_W / 2}
            y={NODE_H / 2}
            text-anchor="middle"
            dominant-baseline="central"
            fill={hasEntity ? "var(--color-text-bright)" : "var(--color-text-muted)"}
            font-size="11"
            font-family="var(--font-mono)"
          >
            {node.skillKey.length > 14 ? node.skillKey.slice(0, 12) + "…" : node.skillKey}
          </text>

          <!-- Tier badge -->
          {#if tier >= 0}
            <rect
              x={NODE_W - 22}
              y="2"
              width="20"
              height="12"
              rx="2"
              fill={TIER_COLORS[tier % TIER_COLORS.length]}
              opacity="0.8"
            />
            <text
              x={NODE_W - 12}
              y="10"
              text-anchor="middle"
              fill="white"
              font-size="8"
              font-weight="600"
            >T{tier + 1}</text>
          {/if}

          <!-- Link indicator for entities -->
          {#if hasEntity}
            <circle
              cx="6"
              cy="6"
              r="3"
              fill="var(--color-accent)"
            />
          {/if}
        </g>
      {/each}
    </svg>
  </div>

  <!-- Tier legend -->
  {#if tree.tiers.length > 0}
    <div class="tier-legend">
      {#each tree.tiers as tier, idx}
        <div class="tier-item">
          <span class="tier-dot" style="background: {TIER_COLORS[idx % TIER_COLORS.length]}"></span>
          <span class="tier-name">T{idx + 1}</span>
          <span class="tier-skills">{tier.skills.length} skills</span>
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .tree-canvas-wrap {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
  }

  .tree-header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--color-border-subtle);
    flex-shrink: 0;
  }

  .tree-title {
    font-size: 14px;
    font-weight: 600;
    color: var(--color-text-bright);
  }

  .tree-meta {
    font-size: 11px;
    color: var(--color-text-faint);
  }

  .canvas-scroll {
    flex: 1;
    overflow: auto;
    background:
      radial-gradient(circle, var(--color-border-subtle) 1px, transparent 1px);
    background-size: 20px 20px;
    background-color: var(--color-bg-app);
  }

  .tree-svg {
    display: block;
    min-width: 100%;
    min-height: 100%;
  }

  .node-group {
    cursor: pointer;
    outline: none;
  }
  .node-group:focus-visible rect {
    stroke: var(--color-accent);
    stroke-width: 2;
  }

  .tier-legend {
    display: flex;
    gap: 14px;
    padding: 8px 16px;
    border-top: 1px solid var(--color-border-subtle);
    background: var(--color-bg-surface);
    flex-shrink: 0;
  }

  .tier-item {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .tier-dot {
    width: 8px;
    height: 8px;
    border-radius: 2px;
  }

  .tier-name {
    font-size: 10px;
    font-weight: 600;
    color: var(--color-text-muted);
  }

  .tier-skills {
    font-size: 10px;
    color: var(--color-text-faint);
  }
</style>
