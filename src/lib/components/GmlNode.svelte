<script lang="ts">
  import { Handle, Position, type NodeProps } from '@xyflow/svelte';

  let { data }: NodeProps = $props();

  // ── Metadata injected by HookCanvas ──────────────────────
  let isStmt = $derived(data._isStmt as boolean);
  let dataInputs = $derived((data._dataInputs as string[]) ?? []);
  let execOutputs = $derived((data._execOutputs as string[]) ?? []);
  let nodeType = $derived((data._nodeType as string) ?? '');
  let category = $derived(typeCategory(nodeType));
  let nodeWidth = $derived(data._width as number | undefined);

  // ── Header identity ──────────────────────────────────────
  let identity = $derived(headerIdentity(nodeType, data as Record<string, unknown>));

  // ── Structured display ports ─────────────────────────────
  interface DisplayPort {
    name: string;
    kind: 'atom' | 'edge';
    label?: string;
  }

  let displayPorts = $derived.by(() => {
    const edgeSet = new Set(dataInputs);
    const headerSet = new Set(getHeaderKeys(nodeType));
    const skip = new Set([
      '_nodeType', '_isStmt', '_dataInputs', '_execOutputs',
      'argCount', 'indexCount', 'condCount', 'elementCount',
      'group', 'local', 'initNode', 'cases',
    ]);
    const ports: DisplayPort[] = [];
    const seen = new Set<string>();

    for (const [key, val] of Object.entries(data as Record<string, unknown>)) {
      if (skip.has(key) || headerSet.has(key) || key.startsWith('_') || key.endsWith('Block')) continue;
      seen.add(key);
      if (edgeSet.has(key)) {
        ports.push({ name: key, kind: 'edge' });
      } else if (typeof val === 'object' && val !== null && 't' in (val as Record<string, unknown>)) {
        ports.push({ name: key, kind: 'atom', label: atomLabel(val) });
      }
    }
    // Edge ports not in data keys (value comes entirely from edge)
    for (const ep of dataInputs) {
      if (!seen.has(ep)) {
        ports.push({ name: ep, kind: 'edge' });
      }
    }
    ports.sort(portSort);
    return ports;
  });

  // ── Bottom handles: exec-out (sequential) + named exits ──
  // For stmt with no exits: just exec-out (no label needed)
  // For control with exits: exec-out NOT added — control flow is fully
  //   described by named exits. The "what comes after" is handled by the
  //   parent block's sequential ordering.
  let bottomHandles = $derived.by(() => {
    const handles: { id: string; label: string }[] = [];
    if (execOutputs.length > 0) {
      // Control node: only named exits
      for (const h of execOutputs) {
        handles.push({ id: h, label: h.replace('exec-', '') });
      }
      // Still need exec-out for sequential chaining after the control node
      handles.push({ id: 'exec-out', label: 'next' });
    } else if (isStmt) {
      // Plain statement: single unnamed exec-out
      handles.push({ id: 'exec-out', label: '' });
    }
    return handles;
  });

  // ── Handle Y positions (% of estimated node height) ──────
  // Must match CSS constants: header=30px, portRow=22px, exits=24px, pad=8px
  const H_HEADER = 30;
  const H_PORT = 22;
  const H_EXITS = 24;
  const H_PAD = 8;

  let hasLabeledExits = $derived(bottomHandles.some(h => h.label !== ''));

  let estNodeHeight = $derived.by(() => {
    const ports = displayPorts.length;
    const exits = hasLabeledExits ? H_EXITS : 0;
    return Math.max(44, H_HEADER + ports * H_PORT + exits + H_PAD);
  });

  function dataHandleTop(handleId: string): number {
    const idx = displayPorts.findIndex(p => p.name === handleId);
    if (idx === -1) return 50;
    const centerPx = H_HEADER + (idx + 0.5) * H_PORT;
    return (centerPx / estNodeHeight) * 100;
  }

  function outHandleTop(): number {
    // Center of port area if ports exist, otherwise center of node
    if (displayPorts.length > 0) {
      const portsCenter = H_HEADER + (displayPorts.length * H_PORT) / 2;
      return (portsCenter / estNodeHeight) * 100;
    }
    return 50;
  }

  // ── Helper functions ─────────────────────────────────────

  function headerIdentity(type: string, d: Record<string, unknown>): string {
    switch (type) {
      case 'call': return shortFn(String(d.fn ?? ''));
      case 'assign': {
        const local = d.local ? 'var ' : '';
        return `${local}${atomLabel(d.lhs)} =`;
      }
      case 'compound': return `${atomLabel(d.lhs)} ${d.op}=`;
      case 'binary': return String(d.op);
      case 'unary': return String(d.op);
      case 'prefix': return `${d.op}${atomLabel(d.target)}`;
      case 'postfix': return `${atomLabel(d.target)}${d.op}`;
      case 'var': {
        const scope = d.scope ? `${d.scope}.` : '';
        return `${scope}${d.name}`;
      }
      case 'num': return String(d.value);
      case 'str': return `"${String(d.value).slice(0, 24)}"`;
      case 'bool': return String(d.value);
      case 'inst': return String(d.inst);
      case 'asset': return String(d.name);
      case 'predefined':
      case 'predefined_multi': return String(d.name);
      case 'macro': return String(d.name);
      case 'enum': return `${d.enumName}.${d.enumValue}`;
      case 'var_decl': return (d.names as string[])?.join(', ') ?? '';
      case 'raw':
      case 'raw_expr': return String(d.code ?? '').slice(0, 30);
      default: return '';
    }
  }

  function getHeaderKeys(type: string): string[] {
    switch (type) {
      case 'call': return ['fn'];
      case 'assign': return ['lhs'];
      case 'compound': return ['op', 'lhs'];
      case 'binary': return ['op'];
      case 'unary': return ['op'];
      case 'prefix': return ['op', 'target'];
      case 'postfix': return ['op', 'target'];
      case 'var': return ['name', 'scope'];
      case 'num': return ['value'];
      case 'str': return ['value'];
      case 'bool': return ['value'];
      case 'inst': return ['inst'];
      case 'asset': return ['name', 'assetId', 'assetType'];
      case 'predefined':
      case 'predefined_multi': return ['name', 'predefinedValue'];
      case 'macro': return ['name'];
      case 'enum': return ['enumName', 'enumValue', 'raw'];
      case 'var_decl': return ['names'];
      case 'raw':
      case 'raw_expr': return ['code'];
      default: return [];
    }
  }

  function shortFn(fn: string): string {
    return fn.replace(/^gml_Script_/, '');
  }

  function atomLabel(val: unknown): string {
    if (val === undefined) return '…';
    if (val === null) return 'null';
    if (typeof val !== 'object') return String(val);
    const obj = val as Record<string, unknown>;
    switch (obj.t) {
      case 'num': return String(obj.value);
      case 'str': return `"${String(obj.value).slice(0, 20)}"`;
      case 'bool': return String(obj.value);
      case 'var': {
        const scope = obj.scope ? `${obj.scope}.` : '';
        return `${scope}${obj.name}`;
      }
      case 'inst': return String(obj.inst);
      case 'asset': return String(obj.name);
      case 'predefined':
      case 'predefined_multi': return String(obj.name);
      case 'macro': return String(obj.name);
      case 'enum': return `${obj.enum}.${obj.value}`;
      default: return '?';
    }
  }

  function portSort(a: DisplayPort, b: DisplayPort): number {
    const ai = numSuffix(a.name);
    const bi = numSuffix(b.name);
    if (ai !== null && bi !== null) return ai - bi;
    if (ai !== null) return -1;
    if (bi !== null) return 1;
    return a.name.localeCompare(b.name);
  }

  function numSuffix(name: string): number | null {
    const m = name.match(/(\d+)$/);
    return m ? +m[1] : null;
  }

  function typeCategory(t: string): 'stmt' | 'expr' | 'control' | 'literal' {
    if (['if', 'for', 'while', 'repeat', 'do_until', 'switch', 'with'].includes(t)) return 'control';
    if (['num', 'str', 'bool', 'inst', 'asset', 'predefined', 'predefined_multi', 'macro', 'enum'].includes(t)) return 'literal';
    if (['binary', 'unary', 'call', 'ternary', 'short_circuit', 'nullish', 'var', 'array_init', 'raw_expr'].includes(t)) return 'expr';
    return 'stmt';
  }
</script>

<!-- ── HANDLES: exec-in (top) ─────────────────────── -->
{#if isStmt}
  <Handle type="target" position={Position.Top} id="exec-in" class="handle-exec" />
{/if}

<!-- ── HANDLES: data inputs (left, aligned to port rows) ── -->
{#each dataInputs as handleId}
  <Handle
    type="target"
    position={Position.Left}
    id={handleId}
    class="handle-data"
    style="top: {dataHandleTop(handleId)}%"
  />
{/each}

<!-- ── HANDLES: data output (right, expr only) ────── -->
{#if !isStmt}
  <Handle
    type="source"
    position={Position.Right}
    id="out"
    class="handle-data"
    style="top: {outHandleTop()}%"
  />
{/if}

<!-- ── HANDLES: exec outputs (bottom) ─────────────── -->
{#each bottomHandles as bh, i}
  <Handle
    type="source"
    position={Position.Bottom}
    id={bh.id}
    class="handle-exec"
    style="left: {((i + 1) / (bottomHandles.length + 1)) * 100}%"
  />
{/each}

<!-- ── NODE BODY ──────────────────────────────────── -->
<div
  class="gml-node"
  class:cat-stmt={category === 'stmt'}
  class:cat-control={category === 'control'}
  class:cat-expr={category === 'expr'}
  class:cat-literal={category === 'literal'}
  style:min-width="{nodeWidth}px"
>
  <!-- Header: type badge + identity + output indicator -->
  <div class="node-header">
    <span class="type-badge">{nodeType}</span>
    {#if identity}
      <span class="identity" title={identity}>{identity}</span>
    {/if}
    {#if !isStmt}
      <span class="out-badge">→</span>
    {/if}
  </div>

  <!-- Port rows: structured display of inputs -->
  {#if displayPorts.length > 0}
    <div class="node-ports">
      {#each displayPorts as port}
        <div class="port-row" class:port-is-edge={port.kind === 'edge'}>
          <span class="port-dot" class:dot-atom={port.kind === 'atom'} class:dot-edge={port.kind === 'edge'}></span>
          <span class="port-name">{port.name}</span>
          {#if port.kind === 'atom' && port.label}
            <span class="port-value" title={port.label}>{port.label}</span>
          {:else if port.kind === 'edge'}
            <span class="port-arrow">←</span>
          {/if}
        </div>
      {/each}
    </div>
  {/if}

  <!-- Exit labels: absolute positioned to align with handles -->
  {#if hasLabeledExits}
    <div class="node-exits">
      {#each bottomHandles as bh, i}
        {#if bh.label}
          <span
            class="exit-label"
            style="left: {((i + 1) / (bottomHandles.length + 1)) * 100}%"
          >{bh.label}</span>
        {/if}
      {/each}
    </div>
  {/if}
</div>

<style>
  .gml-node {
    padding: 4px 0;
    border-radius: 6px;
    font-family: 'JetBrains Mono', 'Fira Code', monospace;
    font-size: 11px;
    min-width: 120px;
    border: 1.5px solid;
    overflow: hidden;
  }

  /* ── Category colors ── */
  .cat-stmt {
    background: #1e1e2e;
    border-color: #45475a;
    color: #cdd6f4;
  }
  .cat-control {
    background: #2d2440;
    border-color: #7c5cbf;
    color: #e0d4f7;
  }
  .cat-expr {
    background: #1a2e1a;
    border-color: #4a8a4a;
    color: #b8dbb8;
  }
  .cat-literal {
    background: #2a2520;
    border-color: #7a6a50;
    color: #d4c8a8;
    min-width: 60px;
  }

  /* ── Header ── */
  .node-header {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 10px 4px;
    min-height: 22px;
  }
  .type-badge {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    opacity: 0.5;
    flex-shrink: 0;
  }
  .identity {
    flex: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: 600;
  }
  .out-badge {
    flex-shrink: 0;
    color: #6aaa6a;
    font-weight: bold;
    font-size: 13px;
  }

  /* ── Port rows ── */
  .node-ports {
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    padding: 2px 0;
  }
  .port-row {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 2px 10px;
    height: 18px;
    font-size: 10px;
  }
  .port-is-edge {
    background: rgba(100, 160, 255, 0.04);
  }
  .port-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .dot-atom {
    background: #888;
  }
  .dot-edge {
    background: transparent;
    border: 1.5px solid #64a0ff;
  }
  .port-name {
    color: rgba(255, 255, 255, 0.45);
    flex-shrink: 0;
    min-width: 28px;
  }
  .port-value {
    color: rgba(255, 255, 255, 0.75);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 1;
  }
  .port-arrow {
    color: #64a0ff;
    font-size: 11px;
  }

  /* ── Exit labels (aligned to handles) ── */
  .node-exits {
    position: relative;
    height: 20px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }
  .exit-label {
    position: absolute;
    transform: translateX(-50%);
    top: 2px;
    font-size: 8px;
    color: #8b8bab;
    background: rgba(255, 255, 255, 0.06);
    padding: 1px 5px;
    border-radius: 3px;
    white-space: nowrap;
  }

  /* ── Handle styles (global — Svelte Flow renders handles outside component) ── */
  :global(.handle-exec) {
    width: 8px !important;
    height: 8px !important;
    background: #666 !important;
    border: 2px solid #444 !important;
    border-radius: 2px !important;
  }
  :global(.handle-data) {
    width: 8px !important;
    height: 8px !important;
    background: #64a0ff !important;
    border: 2px solid #3a6abf !important;
    border-radius: 50% !important;
  }
</style>
