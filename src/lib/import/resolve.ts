/**
 * Resource index resolution maps for datamine imports.
 *
 * Loads object_index_map.json and sound_index_map.json from the datamine
 * meta output, providing {numeric_index → resource_name} lookups.
 *
 * Used by extract-create0.ts to resolve raw numeric references in GML AST
 * back to symbolic names (e.g. main_spell: 5524 → "o_advance").
 */

import * as fs from "node:fs";
import * as path from "node:path";

export interface ResolveMaps {
  /** Object index → name (e.g. 5524 → "o_advance") */
  readonly objects: ReadonlyMap<number, string>;
  /** Sound index → name (e.g. 1976 → "snd_sword_preparation_cast") */
  readonly sounds: ReadonlyMap<number, string>;
  /** Sprite index → name (e.g. 287 → "s_FencersStancePart") */
  readonly sprites: ReadonlyMap<number, string>;
}

/**
 * Load resolution maps from datamine meta directory.
 *
 * @param metaDir - Path to datamine output/{version}/meta/
 */
export function loadResolveMaps(metaDir: string): ResolveMaps {
  const objects = loadIndexMap(path.join(metaDir, "object_index_map.json"));
  const sounds = loadIndexMap(path.join(metaDir, "sound_index_map.json"));
  const sprites = loadIndexMap(path.join(metaDir, "sprite_index_map.json"));
  return { objects, sounds, sprites };
}

function loadIndexMap(filePath: string): Map<number, string> {
  const raw: Record<string, string> = JSON.parse(
    fs.readFileSync(filePath, "utf-8"),
  );
  const map = new Map<number, string>();
  for (const [k, v] of Object.entries(raw)) {
    map.set(Number(k), v);
  }
  return map;
}
