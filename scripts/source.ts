import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import type { DsExport } from "../packages/ds-cli/cli/lib/exports";
import type { FlatToken } from "../packages/ds-cli/cli/lib/tokens";
import { loadCompilerOptions } from "../packages/ds-cli/cli/lib/typescript";
import { cssVarName, tokens } from "../packages/ds/src/tokens/tokens";
import { COMPONENTS_DIR, ENTRY, fromRoot } from "./repo";

export function componentDir(name: string): string {
  return fromRoot(COMPONENTS_DIR, name);
}

export function componentFile(name: string): string {
  return join(componentDir(name), `${name}.tsx`);
}

export function listComponents(): string[] {
  const dir = fromRoot(COMPONENTS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(componentFile(entry.name)))
    .map((entry) => entry.name)
    .sort();
}

export function readExports(): DsExport[] {
  const entry = fromRoot(ENTRY);
  const program = ts.createProgram([entry], loadCompilerOptions(fromRoot("tsconfig.json")));
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(entry);
  const moduleSymbol = source && checker.getSymbolAtLocation(source);
  if (!moduleSymbol) return [];

  const components = new Set(listComponents());
  return checker
    .getExportsOfModule(moduleSymbol)
    .map((symbol): DsExport => {
      const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
      const isValue = (target.flags & ts.SymbolFlags.Value) !== 0;
      const kind = components.has(symbol.name) ? "component" : isValue ? "value" : "type";
      return { name: symbol.name, kind };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

type TokenTree = { readonly [key: string]: string | TokenTree };

function flatten(tree: TokenTree, prefix: string[]): FlatToken[] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const segments = [...prefix, key];
    if (typeof value !== "string") return flatten(value, segments);
    const path = segments.join(".");
    return [{ path, category: segments[0], cssVar: cssVarName(path), usage: `token("${path}")`, value }];
  });
}

export function readTokens(): FlatToken[] {
  return flatten(tokens, []);
}
