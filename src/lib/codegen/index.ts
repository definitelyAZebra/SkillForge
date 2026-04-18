// Core AST types + printer
export type { GmlStmt, GmlExpr } from "./gml-ast";
export { printStmt, printExpr, printBlock } from "./gml-ast-printer";

// Text generation (kept)
export { generateNameEntry, generateInfoEntry } from "./generate-text";
export type { TextEntry } from "./generate-text";

// Hook boilerplate + event assembly
export { generateHookBoilerplate } from "./hook-boilerplate";
export type { HookBoilerplate, BoilerplateContext } from "./hook-boilerplate";
export { assembleEvent } from "./assemble-event";
export type { AssembleContext } from "./assemble-event";

// Full project codegen
export { generateFullProject } from "./generate-full";
export type { CodeEntry } from "./generate-full";

// CSX injection script generation
export { generateCsx, buildCsx } from "./generate-csx";
export type { CsxObjectDef } from "./generate-csx";
