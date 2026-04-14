<script lang="ts">
  /**
   * HookCanvas — Svelte Flow wrapper for viewing an AST as a visual node graph.
   *
   * Takes a CanvasGraph, applies dagre layout, and renders it with Svelte Flow.
   */
  import {
    SvelteFlow,
    Background,
    Controls,
    MiniMap,
    BackgroundVariant,
    type Node,
    type Edge,
    type NodeTypes,
  } from '@xyflow/svelte';
  import '@xyflow/svelte/dist/style.css';

  import type { CanvasGraph } from '$lib/graph/types';
  import { layoutGraph, type LayoutOptions } from '$lib/graph/layout';
  import GmlNode from './GmlNode.svelte';

  interface Props {
    graph: CanvasGraph;
    layoutOptions?: LayoutOptions;
  }
  let { graph, layoutOptions }: Props = $props();

  const nodeTypes: NodeTypes = {
    gml: GmlNode as any,
  } as const;

  /** Convert CanvasGraph → Svelte Flow nodes/edges with layout applied. */
  function prepare(g: CanvasGraph, opts?: LayoutOptions) {
    const laid = layoutGraph(g, opts);

    const nodes: Node[] = laid.nodes.map((n) => ({
      id: n.id,
      type: 'gml',
      position: n.position,
      data: {
        ...n.data,
        _nodeType: n.type,
        _hasInputs: laid.edges.some((e) => e.target === n.id),
      },
    }));

    const edges: Edge[] = laid.edges.map((e) => ({
      id: e.id,
      source: e.source,
      sourceHandle: e.sourceHandle,
      target: e.target,
      targetHandle: e.targetHandle,
      animated: true,
    }));

    return { nodes, edges };
  }

  let result = $derived(prepare(graph, layoutOptions));
  let nodes = $state.raw<Node[]>([]);
  let edges = $state.raw<Edge[]>([]);

  $effect(() => {
    nodes = result.nodes;
    edges = result.edges;
  });
</script>

<div class="hook-canvas">
  <SvelteFlow
    bind:nodes
    bind:edges
    {nodeTypes}
    fitView
    colorMode="dark"
    minZoom={0.1}
    maxZoom={3}
    proOptions={{ hideAttribution: true }}
  >
    <Background variant={BackgroundVariant.Dots} gap={16} />
    <Controls />
    <MiniMap />
  </SvelteFlow>
</div>

<style>
  .hook-canvas {
    width: 100%;
    height: 100%;
  }
</style>
