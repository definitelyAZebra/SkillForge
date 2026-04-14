<script lang="ts">
  import { Handle, Position, type NodeProps } from '@xyflow/svelte';

  let { data }: NodeProps = $props();

  /** Build a human-readable one-line summary from node data + type. */
  function label(): string {
    const type = data._nodeType as string ?? '?';
    switch (type) {
      case 'assign': {
        const local = data.local ? 'var ' : '';
        const lhs = atomLabel(data.lhs);
        const rhs = atomLabel(data.rhs);
        return `${local}${lhs} = ${rhs}`;
      }
      case 'compound': return `${atomLabel(data.lhs)} ${data.op}= ${atomLabel(data.rhs)}`;
      case 'call': return `${data.fn}(${argsList(data)})`;
      case 'if': return `if (${atomLabel(data.cond)})`;
      case 'with': return `with (${atomLabel(data.target)})`;
      case 'for': return 'for (…)';
      case 'while': return `while (${atomLabel(data.cond)})`;
      case 'repeat': return `repeat (${atomLabel(data.count)})`;
      case 'do_until': return `do … until (${atomLabel(data.cond)})`;
      case 'switch': return `switch (${atomLabel(data.expr)})`;
      case 'return': return data.value !== undefined ? `return ${atomLabel(data.value)}` : 'return';
      case 'exit': return 'exit';
      case 'break': return 'break';
      case 'continue': return 'continue';
      case 'var_decl': return `var ${(data.names as string[]).join(', ')}`;
      case 'prefix': return `${data.op}${atomLabel(data.target)}`;
      case 'postfix': return `${atomLabel(data.target)}${data.op}`;
      case 'raw': return (data.code as string).slice(0, 40);

      // Expression nodes
      case 'num': return String(data.value);
      case 'str': return `"${String(data.value).slice(0, 20)}"`;
      case 'bool': return String(data.value);
      case 'var': return varLabel(data);
      case 'inst': return String(data.inst);
      case 'binary': return `… ${data.op} …`;
      case 'unary': return `${data.op}…`;
      case 'ternary': return '… ? … : …';
      case 'short_circuit': return `… ${data.op} …`;
      case 'nullish': return '… ?? …';
      case 'asset': return String(data.name);
      case 'predefined':
      case 'predefined_multi': return String(data.name);
      case 'macro': return String(data.name);
      case 'enum': return `${data.enumName}.${data.enumValue}`;
      case 'array_init': return `[${data.elementCount} items]`;
      case 'raw_expr': return (data.code as string).slice(0, 40);
      default: return type;
    }
  }

  /** Summarize an inline atom or show "…" for edge-connected ports. */
  function atomLabel(val: unknown): string {
    if (val === undefined) return '…';
    if (val === null) return 'null';
    if (typeof val !== 'object') return String(val);
    const obj = val as Record<string, unknown>;
    switch (obj.t) {
      case 'num': return String(obj.value);
      case 'str': return `"${String(obj.value).slice(0, 16)}"`;
      case 'bool': return String(obj.value);
      case 'var': return varLabel(obj);
      case 'inst': return String(obj.inst);
      case 'asset': return String(obj.name);
      case 'predefined':
      case 'predefined_multi': return String(obj.name);
      case 'macro': return String(obj.name);
      case 'enum': return `${obj.enum}.${obj.value}`;
      default: return '…';
    }
  }

  function varLabel(obj: Record<string, unknown>): string {
    const scope = obj.scope ? `${obj.scope}.` : '';
    return `${scope}${obj.name}`;
  }

  function argsList(d: Record<string, unknown>): string {
    const count = (d.argCount as number) ?? 0;
    const parts: string[] = [];
    for (let i = 0; i < Math.min(count, 3); i++) {
      parts.push(atomLabel(d[`arg${i}`]));
    }
    if (count > 3) parts.push('…');
    return parts.join(', ');
  }

  let category = $derived(typeCategory((data._nodeType as string) ?? ''));

  function typeCategory(t: string): 'stmt' | 'expr' | 'control' | 'literal' {
    if (['if', 'for', 'while', 'repeat', 'do_until', 'switch', 'with'].includes(t)) return 'control';
    if (['num', 'str', 'bool', 'inst', 'asset', 'predefined', 'predefined_multi', 'macro', 'enum'].includes(t)) return 'literal';
    if (['binary', 'unary', 'call', 'ternary', 'short_circuit', 'nullish', 'var', 'array_init', 'raw_expr'].includes(t)) return 'expr';
    return 'stmt';
  }
</script>

<div
  class="gml-node"
  class:gml-node-stmt={category === 'stmt'}
  class:gml-node-control={category === 'control'}
  class:gml-node-expr={category === 'expr'}
  class:gml-node-literal={category === 'literal'}
>
  <div class="gml-node-type">{data._nodeType}</div>
  <div class="gml-node-label">{label()}</div>

  {#if data._hasInputs}
    <Handle type="target" position={Position.Top} />
  {/if}
  <Handle type="source" position={Position.Bottom} id="out" />
</div>

<style>
  .gml-node {
    padding: 6px 10px;
    border-radius: 6px;
    font-family: var(--font-mono);
    font-size: 11px;
    min-width: 120px;
    max-width: 280px;
    border: 1px solid var(--color-border-subtle);
  }
  .gml-node-stmt {
    background: var(--color-bg-elevated);
    color: var(--color-text-default);
  }
  .gml-node-control {
    background: #2d2440;
    border-color: #5a4a7a;
    color: var(--color-text-bright);
  }
  .gml-node-expr {
    background: #1e2a1e;
    border-color: #3a5a3a;
    color: var(--color-text-default);
  }
  .gml-node-literal {
    background: var(--color-bg-surface);
    border-color: var(--color-border-subtle);
    color: var(--color-text-muted);
  }
  .gml-node-type {
    font-size: 9px;
    color: var(--color-text-faint);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    margin-bottom: 2px;
  }
  .gml-node-label {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
