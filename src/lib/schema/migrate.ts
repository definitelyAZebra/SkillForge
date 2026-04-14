/**
 * Schema migration infrastructure.
 *
 * Each migration transforms a project file JSON from version N to N+1.
 * Migrations are applied in sequence until CURRENT_VERSION is reached.
 */

import type { SkillForgeFile } from "./entity";

const CURRENT_VERSION = 1;

type MigrationFn = (data: Record<string, unknown>) => Record<string, unknown>;

const migrations: Map<number, MigrationFn> = new Map();

/** Register a migration from `fromVersion` to `fromVersion + 1`. */
export function registerMigration(fromVersion: number, fn: MigrationFn): void {
  if (migrations.has(fromVersion)) {
    throw new Error(`Migration from version ${fromVersion} already registered`);
  }
  migrations.set(fromVersion, fn);
}

/** Apply all needed migrations to bring data up to CURRENT_VERSION. */
export function migrateToLatest(raw: Record<string, unknown>): SkillForgeFile {
  let version = raw.version as number;
  let data = structuredClone(raw);

  while (version < CURRENT_VERSION) {
    const fn = migrations.get(version);
    if (!fn) {
      throw new Error(
        `No migration registered for version ${version} → ${version + 1}`
      );
    }
    data = fn(data);
    version++;
    data.version = version;
  }

  return data as unknown as SkillForgeFile;
}
