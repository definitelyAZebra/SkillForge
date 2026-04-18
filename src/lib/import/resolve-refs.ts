/**
 * Context-aware resolution of numeric indices in GML AST bodies.
 *
 * Walks the AST and replaces known numeric references (object/sound/sprite
 * indices) with symbolic GML macro names. This makes the seed data:
 *   - Human-readable (o_pass_skill_sharpened_edge vs 6377)
 *   - Version-stable (names survive game patches, indices may shift)
 *
 * Resolution is context-aware — only specific argument positions of known
 * functions are resolved, to avoid false positives (e.g. num(5) as duration).
 *
 * Known resolution patterns:
 *   scr_skill_call_passive(objectId, owner)      → arg[0] objects
 *   scr_skill_call_buff(objectId, owner)          → arg[0] objects
 *   scr_hit_deformation(target, objectId)         → arg[1] objects
 *   scr_effect_update(objectId, ...)              → arg[0] objects
 *   scr_instance_in_list(objectId)                → arg[0] objects
 *   scr_instance_exists_in_list(objectId)         → arg[0] objects
 *   instance_create_depth(x, y, d, objectId)      → arg[3] objects
 *   scr_guiAnimation_ext(x, y, spriteId, ...)     → arg[2] sprites
 *   choose(sndId, sndId, ...) inside audio calls  → args sounds
 *
 * Array literals with values > 3000 in object map are also resolved
 * (catches cross-references like skill arrays in passives).
 */

import type { ResolveMaps } from "./resolve";

// ─── Resolution rules ──────────────────────────────────────────

/** Call argument positions that hold object indices */
const OBJECT_ARG_RULES: Record<string, number[]> = {
  scr_skill_call_passive: [0],
  scr_skill_call_buff: [0],
  scr_hit_deformation: [1],
  scr_effect_update: [0],
  scr_instance_in_list: [0],
  scr_instance_exists_in_list: [0],
  instance_create_depth: [3],
};

/** Call argument positions that hold sprite indices */
const SPRITE_ARG_RULES: Record<string, number[]> = {
  scr_guiAnimation_ext: [2],
};

/** Functions whose choose(...) args are sound indices */
const SOUND_WRAPPER_FNS = new Set(["scr_audio_play_at"]);

// Threshold: array_init elements above this value are resolved if in object map
const ARRAY_OBJECT_THRESHOLD = 3000;

// ─── Public API ────────────────────────────────────────────────

/**
 * Resolve numeric refs in a handler body array.
 * Returns a new array (immutable walk — original is not modified).
 */
export function resolveBodyRefs(body: any[], maps: ResolveMaps): any[] {
  return body.map((stmt) => resolveNode(stmt, maps, null));
}

// ─── Internal recursive walker ─────────────────────────────────

function resolveNode(node: any, maps: ResolveMaps, parentCtx: ParentCtx | null): any {
  if (node == null || typeof node !== "object") return node;
  if (Array.isArray(node)) return node.map((n) => resolveNode(n, maps, parentCtx));

  switch (node.t) {
    case "call":
      return resolveCall(node, maps);
    case "array_init":
      return resolveArrayInit(node, maps);
    default:
      return resolveGeneric(node, maps);
  }
}

interface ParentCtx {
  fn: string;
  argIndex: number;
}

/** Resolve call arguments based on function-specific rules */
function resolveCall(node: any, maps: ResolveMaps): any {
  const rawFn: string = node.fn;
  // Strip gml_Script_ prefix used by some decompiler ASTs
  const fn = rawFn.startsWith("gml_Script_") ? rawFn.slice(11) : rawFn;
  const args: any[] = node.args ?? [];
  const resolvedArgs = args.map((arg, i) => {
    // Object refs
    const objPositions = OBJECT_ARG_RULES[fn];
    if (objPositions?.includes(i) && arg.t === "num") {
      const name = maps.objects.get(arg.value);
      if (name) return { t: "macro", name };
    }

    // Sprite refs
    const sprPositions = SPRITE_ARG_RULES[fn];
    if (sprPositions?.includes(i) && arg.t === "num") {
      const name = maps.sprites.get(arg.value);
      if (name) return { t: "macro", name };
    }

    // Sound refs: resolve choose() args inside audio wrapper
    if (SOUND_WRAPPER_FNS.has(fn) && arg.t === "call" && arg.fn === "choose") {
      return resolveSoundChoose(arg, maps);
    }

    // Recurse into nested calls/expressions
    return resolveNode(arg, maps, { fn, argIndex: i });
  });

  return { ...node, args: resolvedArgs };
}

/** Resolve choose() call where all args are sound indices */
function resolveSoundChoose(node: any, maps: ResolveMaps): any {
  const args = (node.args ?? []).map((arg: any) => {
    if (arg.t === "num") {
      const name = maps.sounds.get(arg.value);
      if (name) return { t: "macro", name };
    }
    return arg;
  });
  return { ...node, args };
}

/** Resolve array_init elements — large numbers likely object refs */
function resolveArrayInit(node: any, maps: ResolveMaps): any {
  const elements = (node.elements ?? []).map((el: any) => {
    if (el.t === "num" && el.value >= ARRAY_OBJECT_THRESHOLD) {
      const name = maps.objects.get(el.value);
      if (name) return { t: "macro", name };
    }
    return resolveNode(el, maps, null);
  });
  return { ...node, elements };
}

/** Generic recursive walk for all other node types */
function resolveGeneric(node: any, maps: ResolveMaps): any {
  const result: any = {};
  for (const [key, val] of Object.entries(node)) {
    if (val != null && typeof val === "object") {
      result[key] = resolveNode(val, maps, null);
    } else {
      result[key] = val;
    }
  }
  return result;
}
