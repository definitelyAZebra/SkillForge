/**
 * File I/O operations via Tauri commands.
 * Save/load .skillforge project files + export generated GML.
 */

import { invoke } from "@tauri-apps/api/core";
import { save, open } from "@tauri-apps/plugin-dialog";
import type { SkillFile } from "$lib/schema";
import type { ProjectFile } from "$lib/schema";
import { parseSkillFile, parseProjectFile } from "$lib/schema";
import type { GeneratedEvent } from "$lib/codegen";

const SKILLFORGE_FILTER = {
  name: "SkillForge Project",
  extensions: ["skillforge"],
};

const PROJECT_FILTER = {
  name: "SkillForge Project File",
  extensions: ["sfproject"],
};

const CSX_FILTER = {
  name: "UTMT Script",
  extensions: ["csx"],
};

/**
 * Show "Save As" dialog and write the project to disk.
 * Returns the chosen file path, or null if cancelled.
 */
export async function saveProject(file: SkillFile, currentPath?: string): Promise<string | null> {
  const path = await save({
    defaultPath: currentPath ?? `${file.data.meta.name}.skillforge`,
    filters: [SKILLFORGE_FILTER],
  });
  if (!path) return null;

  const json = JSON.stringify(file, null, 2);
  await invoke("write_text_file", { path, contents: json });
  return path;
}

/**
 * Show "Open" dialog, read and validate a .skillforge file.
 * Returns { path, file } or null if cancelled.
 */
export async function openProject(): Promise<{ path: string; file: SkillFile } | null> {
  const path = await open({
    filters: [SKILLFORGE_FILTER],
    multiple: false,
    directory: false,
  });
  if (!path) return null;

  const contents: string = await invoke("read_text_file", { path });
  const data = JSON.parse(contents);
  const result = parseSkillFile(data);
  if (!result.success) {
    throw new Error(`Invalid .skillforge file: ${JSON.stringify(result.error)}`);
  }
  return { path, file: data as SkillFile };
}

/**
 * Export all generated files to a directory.
 * Returns the number of files written.
 */
export async function exportFiles(
  events: GeneratedEvent[],
  extraFiles?: { name: string; content: string }[],
): Promise<number | null> {
  const dir = await open({
    directory: true,
    multiple: false,
    title: "Select export directory",
  });
  if (!dir) return null;

  const files: [string, string][] = events.map((e) => [e.filename, e.code]);
  if (extraFiles) {
    for (const f of extraFiles) {
      files.push([f.name, f.content]);
    }
  }

  return await invoke("write_files_to_dir", { dir, files });
}

/**
 * Show "Save As" dialog and write a .csx script to disk.
 * Returns the chosen file path, or null if cancelled.
 */
export async function exportCsx(csxContent: string, skillName: string): Promise<string | null> {
  const path = await save({
    defaultPath: `inject_${skillName}.csx`,
    filters: [CSX_FILTER],
  });
  if (!path) return null;

  await invoke("write_text_file", { path, contents: csxContent });
  return path;
}

// ── Project file I/O (.sfproject) ───────────────────────────────────────

/**
 * Show "Save As" dialog and write the project to disk as .sfproject.
 * Returns the chosen file path, or null if cancelled.
 */
export async function saveProjectFile(project: ProjectFile, currentPath?: string): Promise<string | null> {
  const path = await save({
    defaultPath: currentPath ?? `${project.data.meta.name}.sfproject`,
    filters: [PROJECT_FILTER],
  });
  if (!path) return null;

  const json = JSON.stringify(project, null, 2);
  await invoke("write_text_file", { path, contents: json });
  return path;
}

/**
 * Show "Open" dialog, read and validate a .sfproject file.
 * Returns { path, project } or null if cancelled.
 */
export async function openProjectFile(): Promise<{ path: string; project: ProjectFile } | null> {
  const path = await open({
    filters: [PROJECT_FILTER],
    multiple: false,
    directory: false,
  });
  if (!path) return null;

  const contents: string = await invoke("read_text_file", { path });
  const data = JSON.parse(contents);
  const result = parseProjectFile(data);
  if (!result.success) {
    throw new Error(`Invalid .sfproject file: ${JSON.stringify(result.error)}`);
  }
  return { path, project: data as ProjectFile };
}
