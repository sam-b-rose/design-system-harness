import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { agentPrompt, createWorkspace, scoreWorkspace, type Variant } from "../evals/agent";
import config from "../evals/config";
import { loadTasks } from "../evals/tasks";
import { root } from "./repo";

const MODEL = process.env.MODEL ?? "claude-haiku-5-5";
const TASK_ID = process.env.TASK ?? "settings-card";
const OUT_DIR = resolve(root, process.env.OUT ?? "evals/.tmp/context-treemap");
const TOKENS_PER_CHAR = 0.404;
const VARIANTS: Variant[] = ["none", "full"];
const TIMEOUT_MS = 10 * 60 * 1000;

type Group = "overhead" | "project" | "read" | "command" | "write" | "other";

interface Block {
  group: Group;
  label: string;
  tokens: number;
  detail: string;
}

interface Panel {
  variant: Variant;
  blocks: Block[];
  firstTurn: number;
  finalContext: number;
  turns: number;
  costUsd: number;
  passed: boolean;
}

interface Call {
  id: string;
  name: string;
  input: Record<string, string>;
}

const GROUPS: Record<string, Group> = { Read: "read", Grep: "read", Glob: "read", Bash: "command", Write: "write", Edit: "write", MultiEdit: "write" };

function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  return Array.isArray(content) ? content.map((part) => part.text ?? "").join("") : "";
}

function callLabel(call: Call, workspace: string): string {
  const shorten = (path: string) => (path.includes(basename(workspace)) ? path.slice(path.indexOf(basename(workspace)) + basename(workspace).length + 1) : path);
  const { file_path: file, command, pattern } = call.input;
  if (file) return `${call.name} ${shorten(file)}`;
  if (command) return `$ ${command.replace(/^cd \S+ && /, "").slice(0, 70)}`;
  return `${call.name} ${pattern ?? ""}`.trim();
}

function projectBlocks(workspace: string): Block[] {
  const blocks: Block[] = [];
  const add = (label: string, chars: number, detail: string) => blocks.push({ group: "project", label, tokens: chars * TOKENS_PER_CHAR, detail });
  const agents = join(workspace, "AGENTS.md");
  if (existsSync(agents)) add("AGENTS.md", readFileSync(agents, "utf8").length, "Loaded at the first turn. Estimated from characters.");
  const skills = join(workspace, ".claude/skills");
  if (existsSync(skills)) {
    for (const folder of readdirSync(skills).sort()) {
      const text = readFileSync(join(skills, folder, "SKILL.md"), "utf8");
      const name = text.match(/^name:\s*(.*)$/m)?.[1] ?? folder;
      const description = text.match(/^description:\s*(.*)$/m)?.[1] ?? "";
      add(`skill listing: ${name}`, `${name}: ${description}`.length, "Only the name and description are loaded at the first turn. Estimated from characters.");
    }
  }
  return blocks;
}

function parse(stdout: string, workspace: string): Omit<Panel, "variant" | "passed"> {
  const events = stdout.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  const turns = new Map<string, { context: number; calls: Call[] }>();
  const resultChars = new Map<string, number>();
  for (const event of events) {
    if (event.parent_tool_use_id) continue;
    if (event.type === "assistant") {
      const { id, usage, content } = event.message;
      const turn = turns.get(id) ?? { context: 0, calls: [] };
      turn.context = usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
      for (const part of content) if (part.type === "tool_use") turn.calls.push({ id: part.id, name: part.name, input: part.input });
      turns.set(id, turn);
    }
    if (event.type === "user" && Array.isArray(event.message.content)) {
      for (const part of event.message.content) {
        if (part.type === "tool_result") resultChars.set(part.tool_use_id, resultText(part.content).length);
      }
    }
  }

  const list = [...turns.values()];
  const firstTurn = list[0].context;
  const project = projectBlocks(workspace);
  const overhead = Math.max(0, firstTurn - project.reduce((total, block) => total + block.tokens, 0));
  const blocks: Block[] = [
    { group: "overhead", label: "system prompt, tools, task prompt", tokens: overhead, detail: "Derived: the first-turn total minus the estimated project files." },
    ...project,
  ];

  list.slice(0, -1).forEach((turn, index) => {
    const growth = Math.max(0, list[index + 1].context - turn.context);
    const weights = turn.calls.map((call) => JSON.stringify(call.input).length + (resultChars.get(call.id) ?? 0));
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    turn.calls.forEach((call, position) => {
      blocks.push({
        group: GROUPS[call.name] ?? "other",
        label: callLabel(call, workspace),
        tokens: (growth * weights[position]) / total,
        detail: `Turn ${index + 1}. Context growth that turn, split between its tool calls by size.`,
      });
    });
  });

  const result = events.find((event) => event.type === "result");
  return { blocks, firstTurn, finalContext: list[list.length - 1].context, turns: result.num_turns, costUsd: result.total_cost_usd };
}

async function runVariant(variant: Variant): Promise<Panel> {
  const task = loadTasks().find((candidate) => candidate.id === TASK_ID);
  if (!task) throw new Error(`Unknown task "${TASK_ID}"`);
  const workspace = createWorkspace(variant);
  const args = [...config.agent.args.map((arg) => (arg === "json" ? "stream-json" : arg.replace("{prompt}", agentPrompt(task)))), "--verbose", "--model", MODEL, "--no-session-persistence"];
  console.log(`running ${variant}…`);
  const { stdout, stderr } = spawnSync(config.agent.command, args, { cwd: workspace, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT_MS });
  if (!stdout.trim()) throw new Error(`No output from ${variant}: ${stderr}`);
  writeFileSync(join(OUT_DIR, `${variant}.jsonl`), stdout);
  const parsed = parse(stdout, workspace);
  const score = await scoreWorkspace(workspace, task);
  rmSync(workspace, { recursive: true, force: true });
  return { variant, ...parsed, passed: score.targetExists && score.violations.length === 0 && score.unmetIntent.length === 0 };
}

const PAGE = readFileSync(join(import.meta.dirname, "context-treemap.html"), "utf8");

mkdirSync(OUT_DIR, { recursive: true });
const panels: Panel[] = [];
for (const variant of VARIANTS) panels.push(await runVariant(variant));
const file = join(OUT_DIR, "index.html");
writeFileSync(file, PAGE.replace("__DATA__", JSON.stringify({ task: TASK_ID, model: MODEL, panels })));
console.log(panels.map(({ variant, firstTurn, finalContext, turns, costUsd, passed }) => ({ variant, firstTurn, finalContext, turns, costUsd, passed })));
console.log(`report: ${file}`);
