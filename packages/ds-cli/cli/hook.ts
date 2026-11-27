import { existsSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { formatReport, resolveTargets, runCheck } from "../checks";
import { projectRoot } from "./lib/paths";
import { include } from "./lib/project";

export function hookTarget(input: string): string | undefined {
  const filePath: unknown = JSON.parse(input)?.tool_input?.file_path;
  if (typeof filePath !== "string") return undefined;
  const absolute = resolve(projectRoot, filePath);
  const path = relative(projectRoot, existsSync(absolute) ? realpathSync(absolute) : absolute);
  const inside = (dir: string) => {
    const fromDir = relative(resolve(projectRoot, dir), resolve(projectRoot, path));
    return fromDir !== "" && !fromDir.startsWith("..") && !isAbsolute(fromDir);
  };
  return include.some(inside) ? path : undefined;
}

export async function runHook(input: string): Promise<{ exitCode: number; report?: string }> {
  const target = hookTarget(input);
  if (!target) return { exitCode: 0 };
  const { files } = resolveTargets([target]);
  if (files.length === 0) return { exitCode: 0 };
  const violations = await runCheck(files);
  if (violations.length === 0) return { exitCode: 0 };
  return { exitCode: 2, report: formatReport(violations, files.length) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { exitCode, report } = await runHook(readFileSync(0, "utf8"));
  if (report) console.error(report);
  process.exit(exitCode);
}
