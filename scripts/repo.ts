import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export const DS_DIR = "packages/ds";
export const ENTRY = `${DS_DIR}/src/index.ts`;
export const COMPONENTS_DIR = `${DS_DIR}/src/components`;
export const PLAYGROUND_DIR = "playground";

export function fromRoot(...segments: string[]): string {
  return resolve(root, ...segments);
}
