import { readFileSync } from "node:fs";
import { fromDesignSystem } from "./paths";

export interface FlatToken {
  path: string;
  category: string;
  cssVar: string;
  usage: string;
  value: string;
}

export const TOKENS_DATA = "data/tokens.json";

let cached: FlatToken[] | undefined;

export function listTokens(category?: string): FlatToken[] {
  cached ??= JSON.parse(readFileSync(fromDesignSystem(TOKENS_DATA), "utf8"));
  return category ? cached!.filter((entry) => entry.category === category) : cached!;
}

export function exampleToken(value: RegExp): FlatToken | undefined {
  return listTokens().find((entry) => value.test(entry.value));
}
