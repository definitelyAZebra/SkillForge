/**
 * Dagre-based auto-layout for canvas graphs.
 *
 * Takes a CanvasGraph and assigns position to each node.
 * Statement ordering (root + sub-blocks) determines the graph topology:
 *   - Sequential statements: top-to-bottom edges within a block
 *   - Data edges: expression nodes connect to their consumers
 *   - Sub-blocks: treated as clusters (parent → first child, last child → parent-next)
 */

import { graphlib, layout as dagreLayout } from "@dagrejs/dagre";
import type { CanvasGraph, CanvasNode, CanvasEdge } from "./types";

const NODE_WIDTH = 220;
const NODE_HEIGHT = 48;

export interface LayoutOptions {
  /** Horizontal spacing between nodes. Default: 40 */
  nodesep?: number;
  /** Vertical spacing between ranks. Default: 30 */
  ranksep?: number;
  /** Layout direction. Default: "TB" (top-to-bottom) */
  rankdir?: "TB" | "LR";
}

/** Apply dagre layout to a canvas graph, returning a new graph with updated positions. */
export function layoutGraph(
  graph: CanvasGraph,
  opts?: LayoutOptions,
): CanvasGraph {
  const g = new graphlib.Graph({ compound: true });
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: opts?.rankdir ?? "TB",
    nodesep: opts?.nodesep ?? 40,
    ranksep: opts?.ranksep ?? 30,
    marginx: 20,
    marginy: 20,
  });

  // Add all nodes
  for (const node of graph.nodes) {
    g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }

  // Add data-flow edges
  for (const edge of graph.edges) {
    g.setEdge(edge.source, edge.target);
  }

  // Add sequential ordering edges within blocks
  addBlockSequenceEdges(g, graph.root);
  for (const node of graph.nodes) {
    for (const key of Object.keys(node.data)) {
      const val = node.data[key];
      if (
        Array.isArray(val) &&
        val.length > 0 &&
        typeof val[0] === "string" &&
        key.endsWith("Block")
      ) {
        // Sub-block: connect parent → first child, sequential within block
        addBlockSequenceEdges(g, val as string[]);
        if (val.length > 0) {
          // Parent node flows into sub-block start
          g.setEdge(node.id, val[0] as string);
        }
      }
    }
    // Special: for.initNode
    if (node.data.initNode && typeof node.data.initNode === "string") {
      g.setEdge(node.id, node.data.initNode as string);
    }
  }

  dagreLayout(g);

  // Read positions back
  const posMap = new Map<string, { x: number; y: number }>();
  for (const nodeId of g.nodes()) {
    const laid = g.node(nodeId);
    if (laid) {
      posMap.set(nodeId, {
        x: laid.x - NODE_WIDTH / 2,
        y: laid.y - NODE_HEIGHT / 2,
      });
    }
  }

  const nodes: CanvasNode[] = graph.nodes.map((n) => ({
    ...n,
    position: posMap.get(n.id) ?? n.position,
  }));

  return { nodes, edges: graph.edges, root: graph.root };
}

function addBlockSequenceEdges(
  g: InstanceType<typeof graphlib.Graph>,
  blockIds: readonly string[],
): void {
  for (let i = 0; i < blockIds.length - 1; i++) {
    g.setEdge(blockIds[i], blockIds[i + 1]);
  }
}
