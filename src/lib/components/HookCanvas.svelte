<script lang="ts">
  /**
   * HookCanvas — Svelte Flow wrapper for viewing an AST as a visual node graph.
   *
   * - Generates exec (control-flow) edges from block ordering
   * - Passes through data edges from CanvasGraph
   * - Injects handle metadata (_isStmt, _dataInputs, _execOutputs) per node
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
  import { STMT_TYPES } from '$lib/graph/types';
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

  // ── Exec edge generation ─────────────────────────────────
  function generateExecEdges(g: CanvasGraph): Edge[] {
    const edges: Edge[] = [];
    let eid = 0;
    const nodeMap = new Map(g.nodes.map(n => [n.id, n]));

    function addExec(source: string, sourceHandle: string, target: string) {
      edges.push({
        id: `exec-${eid++}`,
        source,
        sourceHandle,
        target,
        targetHandle: 'exec-in',
        type: 'smoothstep',
        style: 'stroke: #666; stroke-width: 2;',
      });
    }

    function processBlock(blockIds: readonly string[]) {
      for (let i = 0; i < blockIds.length - 1; i++) {
        addExec(blockIds[i], 'exec-out', blockIds[i + 1]);
      }
    }

    // Root block sequential edges
    processBlock(g.root);

    // Sub-blocks from control nodes
    for (const node of g.nodes) {
      const d = node.data;
      switch (node.type) {
        case 'if': {
          const then = d.thenBlock as string[] | undefined;
          if (then?.length) { addExec(node.id, 'exec-then', then[0]); processBlock(then); }
          const els = d.elseBlock as string[] | undefined;
          if (els?.length) { addExec(node.id, 'exec-else', els[0]); processBlock(els); }
          break;
        }
        case 'while':
        case 'repeat':
        case 'do_until':
        case 'with': {
          const body = d.bodyBlock as string[] | undefined;
          if (body?.length) { addExec(node.id, 'exec-body', body[0]); processBlock(body); }
          break;
        }
        case 'for': {
          if (d.initNode && typeof d.initNode === 'string') {
            addExec(node.id, 'exec-init', d.initNode as string);
          }
          const body = d.bodyBlock as string[] | undefined;
          if (body?.length) { addExec(node.id, 'exec-body', body[0]); processBlock(body); }
          const step = d.stepBlock as string[] | undefined;
          if (step?.length) { addExec(node.id, 'exec-step', step[0]); processBlock(step); }
          break;
        }
        case 'switch': {
          const cases = d.cases as Record<string, unknown>[] | undefined;
          if (cases) {
            for (let ci = 0; ci < cases.length; ci++) {
              const caseBody = cases[ci].bodyBlock as string[] | undefined;
              if (caseBody?.length) {
                addExec(node.id, `exec-case-${ci}`, caseBody[0]);
                processBlock(caseBody);
              }
            }
          }
          break;
        }
        case 'block': {
          const children = d.childBlock as string[] | undefined;
          if (children?.length) processBlock(children);
          break;
        }
      }
    }
    return edges;
  }

  // ── Exec outputs per node type ───────────────────────────
  function getExecOutputs(type: string, data: Record<string, unknown>): string[] {
    switch (type) {
      case 'if': {
        const out = ['exec-then'];
        if (data.elseBlock) out.push('exec-else');
        return out;
      }
      case 'while':
      case 'repeat':
      case 'do_until':
      case 'with':
        return ['exec-body'];
      case 'for': {
        const out: string[] = [];
        if (data.initNode) out.push('exec-init');
        out.push('exec-body');
        if (data.stepBlock) out.push('exec-step');
        return out;
      }
      case 'switch': {
        const cases = data.cases as unknown[];
        return cases ? cases.map((_, i) => `exec-case-${i}`) : [];
      }
      default:
        return [];
    }
  }

  // ── Prepare: layout + enrich nodes + generate edges ──────
  function prepare(g: CanvasGraph, opts?: LayoutOptions) {
    const laid = layoutGraph(g, opts);

    // Build set of node IDs that appear in execution blocks (true statements)
    const stmtIds = new Set<string>();
    for (const id of laid.root) stmtIds.add(id);
    for (const n of laid.nodes) {
      for (const [key, val] of Object.entries(n.data)) {
        if (key.endsWith('Block') && Array.isArray(val)) {
          for (const id of val) if (typeof id === 'string') stmtIds.add(id);
        }
        if (key === 'cases' && Array.isArray(val)) {
          for (const c of val as Record<string, unknown>[]) {
            const body = c.bodyBlock;
            if (Array.isArray(body)) for (const id of body) if (typeof id === 'string') stmtIds.add(id);
          }
        }
      }
      if (n.data.initNode && typeof n.data.initNode === 'string') {
        stmtIds.add(n.data.initNode as string);
      }
    }

    // Collect incoming data-edge handles per target node
    const incomingDataHandles = new Map<string, string[]>();
    for (const e of laid.edges) {
      let list = incomingDataHandles.get(e.target);
      if (!list) { list = []; incomingDataHandles.set(e.target, list); }
      list.push(e.targetHandle);
    }

    // Enrich nodes with handle metadata
    const nodes: Node[] = laid.nodes.map((n) => ({
      id: n.id,
      type: 'gml',
      position: n.position,
      data: {
        ...n.data,
        _nodeType: n.type,
        _isStmt: stmtIds.has(n.id),
        _dataInputs: incomingDataHandles.get(n.id) ?? [],
        _execOutputs: getExecOutputs(n.type, n.data),
      },
    }));

    // Data edges (blue, smoothstep for clean orthogonal routing)
    const dataEdges: Edge[] = laid.edges.map((e) => ({
      id: e.id,
      source: e.source,
      sourceHandle: e.sourceHandle,
      target: e.target,
      targetHandle: e.targetHandle,
      type: 'smoothstep',
      animated: true,
      style: 'stroke: #64a0ff; stroke-width: 1.5;',
    }));

    // Exec edges (gray, solid)
    const execEdges = generateExecEdges(laid);

    return { nodes, edges: [...execEdges, ...dataEdges] };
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
