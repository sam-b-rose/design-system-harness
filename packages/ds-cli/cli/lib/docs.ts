import { existsSync, readFileSync } from "node:fs";
import { designSystem, exportNames } from "./exports";
import { fromDesignSystem } from "./paths";

export function componentDocPath(name: string): string {
  return `docs/components/${name.toLowerCase()}.md`;
}

export type DocResult = { ok: true; markdown: string } | { ok: false; message: string };

export function getComponentDoc(requested: string): DocResult {
  const components = exportNames("component");
  const name = components.find((entry) => entry.toLowerCase() === requested.toLowerCase());

  if (!name) {
    const replacement = designSystem().notExported[requested];
    const hint = replacement
      ? `Use ${replacement} (see: ds docs get ${replacement}).`
      : `Real components: ${components.join(", ")}.`;
    return { ok: false, message: `${requested} is not a component in ${designSystem().package}. ${hint}` };
  }

  const file = fromDesignSystem(componentDocPath(name));
  if (!existsSync(file)) {
    return { ok: false, message: `Docs for ${name} are not built. Run: pnpm docs:build` };
  }
  return { ok: true, markdown: readFileSync(file, "utf8") };
}
