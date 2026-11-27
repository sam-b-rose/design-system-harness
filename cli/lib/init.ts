import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { TextResult } from "./format";
import { fromRoot } from "./paths";

export const BLOCK_BEGIN = "<!-- ds:begin -->";
export const BLOCK_END = "<!-- ds:end -->";
export const HOOK_COMMAND = "pnpm -s ds hook";
export const MCP_SERVER_NAME = "design-system";
export const DEFAULT_PROJECT_CONFIG = 'export default { include: ["src"] };\n';
const SKILLS = ["build-ui", "review-ui"];
const SKILLS_DIR = ".claude/skills";

export function agentsBlock(): string {
  const body = readFileSync(fromRoot("AGENTS.md"), "utf8")
    .split("## Commands")[0]
    .replace(/^# AGENTS\.md\n+/, "")
    .replace(/^## /gm, "### ")
    .replaceAll("skills/", `${SKILLS_DIR}/`)
    .trim();
  return `${BLOCK_BEGIN}\n## UI\n\n${body}\n${BLOCK_END}`;
}

function upsertBlock(existing: string | undefined, block: string): string {
  if (existing === undefined) return `${block}\n`;
  const start = existing.indexOf(BLOCK_BEGIN);
  const end = existing.indexOf(BLOCK_END);
  if (start !== -1 && end > start) {
    return existing.slice(0, start) + block + existing.slice(end + BLOCK_END.length);
  }
  return `${existing.trimEnd()}\n\n${block}\n`;
}

function readText(file: string): string | undefined {
  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
}

function writeText(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

function updateJson(file: string, update: (json: Record<string, any>) => void): void {
  const json = JSON.parse(readText(file) ?? "{}");
  update(json);
  writeText(file, `${JSON.stringify(json, null, 2)}\n`);
}

export function init(targetDir: string, options: { mcp?: boolean } = {}): TextResult {
  const target = resolve(targetDir);
  if (!existsSync(target)) return { ok: false, message: `Directory not found: ${targetDir}` };

  const configFile = join(target, "ds.config.ts");
  if (!existsSync(configFile)) writeText(configFile, DEFAULT_PROJECT_CONFIG);

  const agentsFile = join(target, "AGENTS.md");
  writeText(agentsFile, upsertBlock(readText(agentsFile), agentsBlock()));

  for (const skill of SKILLS) {
    cpSync(fromRoot("skills", skill), join(target, SKILLS_DIR, skill), { recursive: true, force: true });
  }

  updateJson(join(target, ".claude/settings.json"), (settings) => {
    settings.hooks ??= {};
    settings.hooks.PostToolUse ??= [];
    const installed = settings.hooks.PostToolUse.some((entry: any) =>
      entry.hooks?.some((hook: any) => hook.command === HOOK_COMMAND),
    );
    if (!installed) {
      settings.hooks.PostToolUse.push({
        matcher: "Write|Edit|MultiEdit",
        hooks: [{ type: "command", command: HOOK_COMMAND }],
      });
    }
  });

  if (options.mcp) {
    updateJson(join(target, ".mcp.json"), (mcp) => {
      mcp.mcpServers ??= {};
      mcp.mcpServers[MCP_SERVER_NAME] = { command: "pnpm", args: ["-s", "ds", "mcp"] };
    });
  }

  return {
    ok: true,
    text: [
      `Set up the design system harness in ${target}:`,
      "",
      "  ds.config.ts              folders ds check and the hook cover (created once, yours to edit)",
      "  AGENTS.md                 rules block between ds:begin and ds:end",
      ...SKILLS.map((skill) => `  ${SKILLS_DIR}/${skill}/`.padEnd(28) + "skill"),
      "  .claude/settings.json     PostToolUse hook that runs ds check on edits",
      ...(options.mcp ? ["  .mcp.json                 MCP server for agents without a shell"] : []),
      "",
      "Run ds init again after upgrading to refresh these files.",
    ].join("\n"),
  };
}
