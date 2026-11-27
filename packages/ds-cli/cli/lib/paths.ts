import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

export const DESIGN_SYSTEM = "@acme/ds";
export const PAGES_DIR = "src/pages";
export const projectRoot = process.cwd();

function findDesignSystem(): string {
  try {
    return dirname(createRequire(join(projectRoot, "package.json")).resolve(`${DESIGN_SYSTEM}/package.json`));
  } catch {
    throw new Error(`${DESIGN_SYSTEM} is not installed in ${projectRoot}. Install it with: pnpm add ${DESIGN_SYSTEM}`);
  }
}

export const designSystemRoot = findDesignSystem();

export function fromDesignSystem(...segments: string[]): string {
  return resolve(designSystemRoot, ...segments);
}
