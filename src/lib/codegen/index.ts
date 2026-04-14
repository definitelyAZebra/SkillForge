// Core AST types + printer
export type { GmlStmt, GmlExpr } from "./gml-ast";
export { printStmt, printExpr, printBlock } from "./gml-ast-printer";

// Text generation (kept)
export { generateNameEntry, generateInfoEntry } from "./generate-text";
export type { TextEntry } from "./generate-text";
