/**
 * Contour-based tree-recursive layout for AST canvas graphs.
 *
 * Key idea: a block [S1, S2, IF, S3, S4] is split into:
 *   - Vertical prefix: [S1, S2] — stacked top-to-bottom
 *   - Fan node: IF — centered above its children:
 *       child 0: then-block subtree
 *       child 1: else-block subtree
 *       child 2: continuation [S3, S4] — recursively laid out the same way
 *
 * Children are placed side-by-side using contour merging (Reingold-Tilford
 * style): each subtree's bounding rects are compared at every Y level to
 * find the minimum horizontal shift that avoids overlap. This lets tall
 * narrow subtrees interleave with short wide ones, producing compact layouts.
 *
 * Pass 1 (measure): bottom-up — build contour (list of bounding rects)
 *   per subtree. Children are contour-merged and shifts are stored.
 *
 * Pass 2 (place): top-down — assign absolute (x,y) using childShifts
 *   from Pass 1. Y is computed during placement (expr stacking needs
 *   actual coords for port alignment).
 */

import type { CanvasGraph, CanvasNode } from "./types";
import { STMT_TYPES } from "./types";

// ═══════════════════════════════════════════════════════════════
// Constants — must match GmlNode.svelte
// ═══════════════════════════════════════════════════════════════

const H_HEADER = 30;
const H_PORT = 22;
const H_EXITS = 24;
const H_PAD = 8;

const EXPR_HGAP = 40;
const STMT_VGAP = 24;
const BLOCK_HGAP = 40;
const BLOCK_VGAP = 28;
const EXPR_MIN_VGAP = 8;
const MARGIN = 40;

// ═══════════════════════════════════════════════════════════════
// Node sizing
// ═══════════════════════════════════════════════════════════════

interface Size { w: number; h: number }

function nodeSize(
  type: string,
  data: Record<string, unknown>,
  dataEdgeCount: number,
  exitCount: number,
): Size {
  let atomCount = 0;
  for (const val of Object.values(data)) {
    if (typeof val === "object" && val !== null && "t" in (val as Record<string, unknown>))
      atomCount++;
  }
  const portCount = atomCount + dataEdgeCount;
  const exits = exitCount > 0 ? H_EXITS : 0;
  const h = H_HEADER + portCount * H_PORT + exits + H_PAD;
  const isWide = STMT_TYPES.has(type) || type === "call";
  const baseW = isWide ? 260 : 200;
  const exitMinW = exitCount > 0 ? (exitCount + 1) * 50 : 0;
  return { w: Math.max(baseW, exitMinW), h: Math.max(44, h) };
}

function getExitCount(type: string, data: Record<string, unknown>): number {
  let n = 0;
  switch (type) {
    case "if": n = 1; if (data.elseBlock) n++; break;
    case "while": case "repeat": case "do_until": case "with": n = 1; break;
    case "for":
      if (data.initNode) n++;
      n++;
      if (data.stepBlock) n++;
      break;
    case "switch":
      n = Array.isArray(data.cases) ? (data.cases as unknown[]).length : 0;
      break;
    default: return 0;
  }
  return n + 1;
}

// ═══════════════════════════════════════════════════════════════
// Port index computation (mirrors GmlNode.svelte displayPorts)
// ═══════════════════════════════════════════════════════════════

const HEADER_KEYS: Record<string, ReadonlySet<string>> = {
  call: new Set(["fn"]),
  assign: new Set(["lhs"]),
  compound: new Set(["op", "lhs"]),
  binary: new Set(["op"]),
  unary: new Set(["op"]),
  prefix: new Set(["op", "target"]),
  postfix: new Set(["op", "target"]),
  var: new Set(["name", "scope"]),
  num: new Set(["value"]),
  str: new Set(["value"]),
  bool: new Set(["value"]),
  inst: new Set(["inst"]),
  asset: new Set(["name", "assetId", "assetType"]),
  predefined: new Set(["name", "predefinedValue"]),
  predefined_multi: new Set(["name", "predefinedValue"]),
  macro: new Set(["name"]),
  enum: new Set(["enumName", "enumValue", "raw"]),
  var_decl: new Set(["names"]),
  raw: new Set(["code"]),
  raw_expr: new Set(["code"]),
};

const SKIP_KEYS = new Set([
  "argCount", "indexCount", "condCount", "elementCount",
  "group", "local", "initNode", "cases",
]);

function isAtomObj(val: unknown): boolean {
  return typeof val === "object" && val !== null && "t" in (val as Record<string, unknown>);
}

function getPortIndex(node: CanvasNode, handleId: string, incoming: string[]): number {
  const hdr = HEADER_KEYS[node.type] ?? new Set();
  const edgeSet = new Set(incoming);
  const ports: string[] = [];
  const seen = new Set<string>();
  for (const [k, v] of Object.entries(node.data)) {
    if (k.startsWith("_") || k.endsWith("Block") || SKIP_KEYS.has(k) || hdr.has(k)) continue;
    seen.add(k);
    if (edgeSet.has(k) || isAtomObj(v)) ports.push(k);
  }
  for (const ep of incoming) {
    if (!seen.has(ep)) ports.push(ep);
  }
  ports.sort(portSort);
  return ports.indexOf(handleId);
}

function portSort(a: string, b: string): number {
  const ai = numSuffix(a), bi = numSuffix(b);
  if (ai !== null && bi !== null) return ai - bi;
  if (ai !== null) return -1;
  if (bi !== null) return 1;
  return a.localeCompare(b);
}

function numSuffix(s: string): number | null {
  const m = s.match(/(\d+)$/);
  return m ? +m[1] : null;
}

// ═══════════════════════════════════════════════════════════════
// Sub-block enumeration
// ═══════════════════════════════════════════════════════════════

interface SubBlock { label: string; ids: string[] }

function getSubBlocks(node: CanvasNode): SubBlock[] {
  const d = node.data, out: SubBlock[] = [];
  switch (node.type) {
    case "if":
      pushBlock(out, "then", d.thenBlock);
      pushBlock(out, "else", d.elseBlock);
      break;
    case "for":
      if (d.initNode && typeof d.initNode === "string")
        out.push({ label: "init", ids: [d.initNode as string] });
      pushBlock(out, "body", d.bodyBlock);
      pushBlock(out, "step", d.stepBlock);
      break;
    case "while": case "repeat": case "do_until": case "with":
      pushBlock(out, "body", d.bodyBlock);
      break;
    case "switch":
      if (Array.isArray(d.cases))
        for (let i = 0; i < (d.cases as unknown[]).length; i++) {
          const c = (d.cases as Record<string, unknown>[])[i];
          pushBlock(out, `case-${i}`, c.bodyBlock);
        }
      break;
    case "block":
      pushBlock(out, "child", d.childBlock);
      break;
    default:
      for (const k of Object.keys(d))
        if (k.endsWith("Block")) pushBlock(out, k.replace("Block", ""), d[k]);
  }
  return out;
}

function pushBlock(out: SubBlock[], label: string, val: unknown): void {
  if (Array.isArray(val) && val.length > 0 && typeof val[0] === "string")
    out.push({ label, ids: val as string[] });
}

// ═══════════════════════════════════════════════════════════════
// Layout
// ═══════════════════════════════════════════════════════════════

export interface LayoutOptions {
  nodesep?: number;
  ranksep?: number;
  rankdir?: "TB" | "LR";
}

/** Bounding rectangle for contour comparison. */
interface BRect {
  left: number;
  right: number;
  top: number;
  bot: number;
}

/**
 * Result of measureBlock. Contains subtree shape as a contour (list of
 * bounding rects) for contour-based sibling placement.
 */
interface BlockMeasure {
  verticalIds: string[];
  fan?: {
    stmtId: string;
    children: BlockMeasure[];
    /** Contour-merged X offsets: children[i] center = parent center + childShifts[i]. */
    childShifts: number[];
  };
  stmtColW: number;
  /** All bounding rects relative to column center x=0, top y=0. */
  contour: BRect[];
  totalH: number;
}

/** Apply contour-based tree layout. */
export function layoutGraph(
  graph: CanvasGraph,
  _opts?: LayoutOptions,
): CanvasGraph {
  const nodeMap = new Map(graph.nodes.map(n => [n.id, n]));

  // ── Indices ──
  const inEdges = new Map<string, { src: string; handle: string }[]>();
  for (const e of graph.edges) {
    let list = inEdges.get(e.target);
    if (!list) { list = []; inEdges.set(e.target, list); }
    list.push({ src: e.source, handle: e.targetHandle });
  }

  const inHandles = new Map<string, string[]>();
  for (const e of graph.edges) {
    let list = inHandles.get(e.target);
    if (!list) { list = []; inHandles.set(e.target, list); }
    if (!list.includes(e.targetHandle)) list.push(e.targetHandle);
  }

  const stmtIds = new Set<string>();
  for (const id of graph.root) stmtIds.add(id);
  for (const n of graph.nodes) {
    for (const [k, v] of Object.entries(n.data)) {
      if (k.endsWith("Block") && Array.isArray(v))
        for (const id of v) if (typeof id === "string") stmtIds.add(id);
      if (k === "cases" && Array.isArray(v))
        for (const c of v as Record<string, unknown>[]) {
          const body = c.bodyBlock;
          if (Array.isArray(body))
            for (const id of body) if (typeof id === "string") stmtIds.add(id);
        }
    }
    if (n.data.initNode && typeof n.data.initNode === "string")
      stmtIds.add(n.data.initNode as string);
  }

  // ── Node sizes ──
  const sizes = new Map<string, Size>();
  for (const n of graph.nodes) {
    sizes.set(n.id, nodeSize(
      n.type, n.data,
      (inHandles.get(n.id) ?? []).length,
      getExitCount(n.type, n.data),
    ));
  }

  // ── Positions (filled by Pass 2) ──
  const pos = new Map<string, { x: number; y: number }>();

  // ── Helpers ──
  const wCache = new Map<string, number>();
  function exprTreeW(id: string): number {
    if (wCache.has(id)) return wCache.get(id)!;
    const s = sizes.get(id)!;
    let deepest = 0;
    for (const { src } of inEdges.get(id) ?? []) {
      if (stmtIds.has(src)) continue;
      deepest = Math.max(deepest, exprTreeW(src) + EXPR_HGAP);
    }
    const w = s.w + deepest;
    wCache.set(id, w);
    return w;
  }

  function stmtExprMargin(id: string): number {
    let m = 0;
    for (const { src } of inEdges.get(id) ?? []) {
      if (stmtIds.has(src)) continue;
      m = Math.max(m, exprTreeW(src) + EXPR_HGAP);
    }
    return m;
  }

  /** Estimate row height: stmt + port-aligned stacked expr inputs. */
  function rowH(id: string): number {
    const s = sizes.get(id)!;
    const inputs = (inEdges.get(id) ?? []).filter(e => !stmtIds.has(e.src));
    if (inputs.length === 0) return s.h;

    const handles = inHandles.get(id) ?? [];
    const node = nodeMap.get(id)!;
    const sorted = inputs
      .map(({ src, handle }) => ({
        src,
        portY: H_HEADER + (Math.max(0, getPortIndex(node, handle, handles)) + 0.5) * H_PORT,
      }))
      .sort((a, b) => a.portY - b.portY);

    let bot = s.h, lastBot = -Infinity;
    for (const { src, portY } of sorted) {
      const es = sizes.get(src)!;
      let cy = portY;
      if (cy - es.h / 2 < lastBot + EXPR_MIN_VGAP) cy = lastBot + EXPR_MIN_VGAP + es.h / 2;
      bot = Math.max(bot, cy + es.h / 2);
      lastBot = cy + es.h / 2;
    }
    return bot;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  //  Contour merge
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Find the minimum horizontal shift so that `incoming` rects (shifted
   * by the returned amount) don't overlap any `placed` rects.
   * Both rect sets share the same Y origin (children all start at y=0).
   */
  function findMinShift(placed: BRect[], incoming: BRect[]): number {
    let minS = 0;
    for (const p of placed) {
      for (const r of incoming) {
        if (p.top < r.bot && r.top < p.bot) {
          const needed = p.right - r.left + BLOCK_HGAP;
          if (needed > minS) minS = needed;
        }
      }
    }
    return minS;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  //  Pass 1: measureBlock (bottom-up, builds contour)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  function measureBlock(blockIds: readonly string[]): BlockMeasure {
    if (blockIds.length === 0)
      return { verticalIds: [], stmtColW: 0, contour: [], totalH: 0 };

    // Split: vertical prefix of non-control stmts, then optional fan
    const verticalIds: string[] = [];
    let fanIdx = -1;
    for (let i = 0; i < blockIds.length; i++) {
      if (getSubBlocks(nodeMap.get(blockIds[i])!).length > 0) {
        fanIdx = i;
        break;
      }
      verticalIds.push(blockIds[i]);
    }

    // Column width = max of all stmts in this vertical column
    const colIds = [...verticalIds];
    if (fanIdx >= 0) colIds.push(blockIds[fanIdx]);
    let stmtColW = 0;
    for (const id of colIds) stmtColW = Math.max(stmtColW, sizes.get(id)!.w);

    // Build contour rects for the column (prefix + fan)
    const contour: BRect[] = [];
    let estY = 0;

    for (const id of verticalIds) {
      const em = stmtExprMargin(id);
      const rh = rowH(id);
      contour.push({
        left: -stmtColW / 2 - em,
        right: stmtColW / 2,
        top: estY,
        bot: estY + rh,
      });
      estY += rh + STMT_VGAP;
    }

    // No fan → simple column
    if (fanIdx < 0) {
      if (estY > 0) estY -= STMT_VGAP;
      return { verticalIds, stmtColW, contour, totalH: Math.max(0, estY) };
    }

    // Fan node
    const fanStmtId = blockIds[fanIdx];
    const fem = stmtExprMargin(fanStmtId);
    const frh = rowH(fanStmtId);
    contour.push({
      left: -stmtColW / 2 - fem,
      right: stmtColW / 2,
      top: estY,
      bot: estY + frh,
    });
    estY += frh + BLOCK_VGAP;
    const estChildrenY = estY;

    // Recursively measure children
    const subs = getSubBlocks(nodeMap.get(fanStmtId)!);
    let children = subs.map(sb => measureBlock(sb.ids));
    if (fanIdx + 1 < blockIds.length)
      children.push(measureBlock(blockIds.slice(fanIdx + 1)));

    // Filter out empty subtrees
    children = children.filter(c => c.contour.length > 0);

    if (children.length === 0) {
      estY -= BLOCK_VGAP;
      return {
        verticalIds,
        fan: { stmtId: fanStmtId, children: [], childShifts: [] },
        stmtColW, contour, totalH: Math.max(0, estY),
      };
    }

    // ── Contour-based sibling placement ──
    // Place children left-to-right, finding minimum shift at each step.
    const shifts: number[] = [];
    let accRects: BRect[] = [];

    for (let i = 0; i < children.length; i++) {
      if (i === 0) {
        shifts.push(0);
        accRects = children[0].contour.slice();
      } else {
        const shift = findMinShift(accRects, children[i].contour);
        shifts.push(shift);
        for (const r of children[i].contour) {
          accRects.push({ left: r.left + shift, right: r.right + shift, top: r.top, bot: r.bot });
        }
      }
    }

    // Center: midpoint of first & last child centers → x=0
    const mid = (shifts[0] + shifts[shifts.length - 1]) / 2;
    for (let i = 0; i < shifts.length; i++) shifts[i] -= mid;

    // Add children rects to contour (shifted + Y-offset)
    for (let i = 0; i < children.length; i++) {
      for (const r of children[i].contour) {
        contour.push({
          left: r.left + shifts[i],
          right: r.right + shifts[i],
          top: r.top + estChildrenY,
          bot: r.bot + estChildrenY,
        });
      }
    }

    const maxChildH = Math.max(0, ...children.map(c => c.totalH));
    return {
      verticalIds,
      fan: { stmtId: fanStmtId, children, childShifts: shifts },
      stmtColW, contour,
      totalH: estChildrenY + maxChildH,
    };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  //  Expr placement helpers
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  function placeExpr(
    id: string, rightX: number, centerY: number,
  ): { top: number; bot: number } {
    const s = sizes.get(id)!;
    const nx = rightX - s.w, ny = centerY - s.h / 2;
    pos.set(id, { x: nx, y: ny });

    let top = ny, bot = ny + s.h;
    const inputs = (inEdges.get(id) ?? []).filter(e => !stmtIds.has(e.src));
    if (inputs.length === 0) return { top, bot };

    const handles = inHandles.get(id) ?? [];
    const sorted = inputs
      .map(({ src, handle }) => ({
        src,
        portY: ny + H_HEADER + (Math.max(0, getPortIndex(nodeMap.get(id)!, handle, handles)) + 0.5) * H_PORT,
      }))
      .sort((a, b) => a.portY - b.portY);

    let lastBot = -Infinity;
    for (const { src, portY } of sorted) {
      const es = sizes.get(src)!;
      let cy = portY;
      if (cy - es.h / 2 < lastBot + EXPR_MIN_VGAP) cy = lastBot + EXPR_MIN_VGAP + es.h / 2;
      const b = placeExpr(src, nx - EXPR_HGAP, cy);
      top = Math.min(top, b.top);
      bot = Math.max(bot, b.bot);
      lastBot = Math.max(b.bot, cy + es.h / 2);
    }
    return { top, bot };
  }

  function placeStmtExprs(stmtId: string): { top: number; bot: number } {
    const sp = pos.get(stmtId)!;
    const s = sizes.get(stmtId)!;
    let top = sp.y, bot = sp.y + s.h;

    const inputs = (inEdges.get(stmtId) ?? []).filter(e => !stmtIds.has(e.src));
    if (inputs.length === 0) return { top, bot };

    const handles = inHandles.get(stmtId) ?? [];
    const sorted = inputs
      .map(({ src, handle }) => ({
        src,
        portY: sp.y + H_HEADER + (Math.max(0, getPortIndex(nodeMap.get(stmtId)!, handle, handles)) + 0.5) * H_PORT,
      }))
      .sort((a, b) => a.portY - b.portY);

    let lastBot = -Infinity;
    for (const { src, portY } of sorted) {
      const es = sizes.get(src)!;
      let cy = portY;
      if (cy - es.h / 2 < lastBot + EXPR_MIN_VGAP) cy = lastBot + EXPR_MIN_VGAP + es.h / 2;
      const b = placeExpr(src, sp.x - EXPR_HGAP, cy);
      top = Math.min(top, b.top);
      bot = Math.max(bot, b.bot);
      lastBot = Math.max(b.bot, cy + es.h / 2);
    }
    return { top, bot };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  //  Pass 2: placeBlock (top-down, uses childShifts)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  function placeBlock(m: BlockMeasure, centerX: number, oy: number) {
    if (m.verticalIds.length === 0 && !m.fan) return;

    const stmtX = centerX - m.stmtColW / 2;
    let cy = oy;

    // Place vertical prefix
    for (const id of m.verticalIds) {
      pos.set(id, { x: stmtX, y: cy });
      const bounds = placeStmtExprs(id);
      cy = Math.max(cy + sizes.get(id)!.h, bounds.bot) + STMT_VGAP;
    }

    // Place fan node + children
    if (m.fan) {
      pos.set(m.fan.stmtId, { x: stmtX, y: cy });
      const bounds = placeStmtExprs(m.fan.stmtId);
      cy = Math.max(cy + sizes.get(m.fan.stmtId)!.h, bounds.bot) + BLOCK_VGAP;

      // Children placed using contour-merged shifts
      for (let i = 0; i < m.fan.children.length; i++) {
        placeBlock(m.fan.children[i], centerX + m.fan.childShifts[i], cy);
      }
    }
  }

  // ── Execute ──
  const rootMeasure = measureBlock(graph.root);
  let minLeft = 0;
  for (const r of rootMeasure.contour) minLeft = Math.min(minLeft, r.left);
  placeBlock(rootMeasure, MARGIN - minLeft, MARGIN);

  // ── Build result ──
  const nodes: CanvasNode[] = graph.nodes.map(n => {
    const s = sizes.get(n.id);
    return {
      ...n,
      position: pos.get(n.id) ?? n.position,
      data: {
        ...n.data,
        _width: s?.w ?? 200,
        _height: s?.h ?? 44,
      },
    };
  });

  return { nodes, edges: graph.edges, root: graph.root };
}
