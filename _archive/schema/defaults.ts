/** Default values for creating new skill projects. */

import type { CsvParams, UnlockConditions, SpellConfig, ActiveSkill, PassiveSkill, SkillFile, SkillProject, BuffData, BuffFile, BuffProject, SkillTreeFile, SkillTreeProject, SkillTreeData, ProjectFile, ProjectData } from "./skill";
import { CURRENT_VERSION } from "./skill";

export const DEFAULT_CSV: CsvParams = {
  target: "Target Object",
  range: 1,
  cooldown: 3,
  mpCost: 0,
  isMovingZone: false,
  duration: 0,
  aoeLength: 0,
  aoeWidth: 0,
  isMovement: false,
  pattern: "normal",
  class: "skill",
  canScaleRange: false,
  startcast: "",
  branch: "none",
  isKnockback: false,
  isCrime: false,
  metacategory: "weapon",
  fmb: 0,
  armorPiercing: 0,
  isAttack: true,
  isStance: false,
  isCharge: false,
  isManeuver: false,
  isSpell: false,
  tags: [],
};

export const DEFAULT_UNLOCK: UnlockConditions = {
  tier: 1,
  levelRequired: 1,
  attributeRequirements: {},
  prerequisiteSkills: [],
};

export const DEFAULT_SPELL: SpellConfig = {
  parent: "o_aoe_spell_animated",
  category: "attack",
  effects: [],
};

export function createActiveSkill(name: string): SkillFile {
  const skill: ActiveSkill = {
    type: "active",
    skillParent: "o_skill",
    csv: { ...DEFAULT_CSV },
    unlock: { ...DEFAULT_UNLOCK },
    formulas: [],
    spell: { ...DEFAULT_SPELL, effects: [] },
  };
  const project: SkillProject = {
    meta: { name, displayName: name, description: "" },
    skill,
  };
  return { $schema: "skillforge", version: CURRENT_VERSION, data: project };
}

export const DEFAULT_BUFF: BuffData = {
  buffParent: "o_buff_stage",
  maxDuration: 10,
  maxStage: 1,
  stack: 0,
  behaviors: [],
};

export function createBuff(name: string): BuffFile {
  const buff: BuffData = { ...DEFAULT_BUFF, behaviors: [] };
  const project: BuffProject = {
    meta: { name, displayName: name, description: "" },
    buff,
  };
  return { $schema: "skillforge-buff", version: CURRENT_VERSION, data: project };
}

export function createPassiveSkill(name: string): SkillFile {
  const skill: PassiveSkill = {
    type: "passive",
    unlock: { ...DEFAULT_UNLOCK },
    formulas: [],
  };
  const project: SkillProject = {
    meta: { name, displayName: name, description: "" },
    skill,
  };
  return { $schema: "skillforge", version: CURRENT_VERSION, data: project };
}

export const DEFAULT_TREE: SkillTreeData = {
  parentCategory: "weapon",
  nodes: [],
  dependencies: [],
};

export function createSkillTree(name: string): SkillTreeFile {
  const tree: SkillTreeData = { ...DEFAULT_TREE, nodes: [], dependencies: [] };
  const project: SkillTreeProject = {
    meta: { name, displayName: name },
    tree,
  };
  return { $schema: "skillforge-tree", version: CURRENT_VERSION, data: project };
}

export function createProject(name: string): ProjectFile {
  const data: ProjectData = {
    meta: { name, displayName: name, description: "" },
    skills: [],
    buffs: [],
    trees: [],
  };
  return { $schema: "skillforge-project", version: CURRENT_VERSION, data };
}
