import type { Rule } from "eslint";
import { designSystem, exportNames } from "../../cli/lib/exports";

function notExportedMessage(name: string): string {
  const prefix = `${name} is not exported by ${designSystem().package}.`;
  const replacement = designSystem().notExported[name];
  if (replacement) {
    return `${prefix} Use ${replacement} (see: ds docs get ${replacement}).`;
  }
  const real = [...exportNames("component"), ...exportNames("value")].join(", ");
  return `${prefix} Real exports: ${real} (see: ds exports).`;
}

export const noUnknownImports: Rule.RuleModule = {
  meta: { type: "problem", schema: [] },
  create(context) {
    const allowed = new Set(exportNames());
    return {
      ImportDeclaration(node) {
        const source = String(node.source.value);
        if (source === designSystem().stylesheet) return;
        if (source.startsWith(`${designSystem().package}/`)) {
          context.report({
            node: node.source,
            message: `Deep import "${source}" is not supported. Import from "${designSystem().package}" only.`,
          });
          return;
        }
        if (source !== designSystem().package) return;

        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier") {
            context.report({
              node: specifier,
              message: `Use named imports from "${designSystem().package}", e.g. import { ${[...allowed][0]} } from "${designSystem().package}", so each import can be checked.`,
            });
            continue;
          }
          const name = specifier.imported.type === "Identifier" ? specifier.imported.name : String(specifier.imported.value);
          if (!allowed.has(name)) {
            context.report({ node: specifier, message: notExportedMessage(name) });
          }
        }
      },
    };
  },
};
