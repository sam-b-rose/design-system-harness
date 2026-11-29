import { readFileSync } from "node:fs";
import { fromDesignSystem } from "./paths";

export interface DsExport {
  name: string;
  kind: "component" | "value" | "type";
}

export interface DesignSystemData {
  package: string;
  layoutComponent: string;
  stylesheet: string;
  exports: DsExport[];
  notExported: Record<string, string>;
}

export const EXPORTS_DATA = "data/exports.json";

let cached: DesignSystemData | undefined;

export function designSystem(): DesignSystemData {
  cached ??= JSON.parse(readFileSync(fromDesignSystem(EXPORTS_DATA), "utf8"));
  return cached!;
}

export function exportNames(kind?: DsExport["kind"]): string[] {
  return designSystem()
    .exports.filter((entry) => !kind || entry.kind === kind)
    .map((entry) => entry.name);
}
