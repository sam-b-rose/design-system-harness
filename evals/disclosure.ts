import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import config from "./config";
import { fromRoot, root } from "../scripts/repo";
import { createWorkspace, agentPrompt, inPool, parseAgentOptions, positiveInteger, scoreWorkspace } from "./agent";
import { applySetup, DISTRACTORS, LOOKALIKE_NAMES, MAX_SIZE, SETUPS, type Distractors, type Setup } from "./disclosure-docs";
import { median, tokensPerChar } from "./disclosure-stats";
import { loadTasks, type Task } from "./tasks";

interface Load {
  turn: number;
  label: string;
  chars: number;
  components: string[];
}

export interface DisclosureRun {
  setup: Setup;
  distractors?: Distractors;
  size: number;
  task: string;
  run: number;
  passed: boolean;
  checkPassed: boolean;
  intentPassed: boolean;
  contexts: number[];
  loads: Load[];
  loadedComponents: string[];
  usedComponents: string[];
  docChars: Record<string, number>;
  agentsMdChars: number;
  totalInputTokens: number | null;
  contextWindow: number | null;
  turns: number | null;
  costUsd: number | null;
  models: string[];
  source: string | null;
  error: string | null;
}

const DEFAULT_MODEL = "claude-haiku-5-5";
const DEFAULT_TASKS = ["empty-state", "import-results", "workspace-settings"];
const DEFAULT_SIZES = "6,30,100";
const TIMEOUT_MS = 10 * 60 * 1000;
const RESULTS_DIR = fromRoot("evals/results");
const USAGE =
  "Usage: pnpm evals:disclosure [--sizes 6,30,100] [--distractors unrelated|lookalike] [--runs <n>] [--concurrency <n>] [--model <id>] [--resume <file.json>] [task-id...]";

const { model = DEFAULT_MODEL, values, positional } = parseAgentOptions(process.argv.slice(2));
const sizes = (values.sizes ?? DEFAULT_SIZES).split(",").map(Number);
const distractors = (values.distractors ?? "unrelated") as Distractors;
const runs = positiveInteger(values.runs, 5, "runs");
const concurrency = positiveInteger(values.concurrency, 4, "concurrency");
const requested = positional.length ? positional : DEFAULT_TASKS;
const tasks = loadTasks().filter((task) => requested.includes(task.id));

if (tasks.length === 0 || !DISTRACTORS.includes(distractors) || sizes.some((size) => !Number.isInteger(size) || size < 6 || size > MAX_SIZE)) {
  console.error(`${USAGE}\nSizes go from 6 to ${MAX_SIZE}.`);
  process.exit(2);
}

const agentArgs = [...config.agent.args.map((arg) => (arg === "json" ? "stream-json" : arg)), "--verbose", "--model", model];

function streamAgent(workspace: string, prompt: string): Promise<{ exitCode: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const args = agentArgs.map((arg) => arg.replace("{prompt}", prompt));
    const child = spawn(config.agent.command, args, { cwd: workspace, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, stdout, stderr });
    });
  });
}

const textOf = (content: unknown): string =>
  typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => part.text ?? "").join("\n") : "";

function readStream(stdout: string, workspace: string, components: string[]) {
  const events = stdout
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line))
    .filter((event) => !event.parent_tool_use_id);
  const contexts = new Map<string, number>();
  const calls = new Map<string, string>();
  const loads: Load[] = [];

  for (const event of events) {
    if (event.type === "assistant") {
      const { id, usage, content } = event.message;
      contexts.set(id, usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0));
      for (const part of content) {
        if (part.type !== "tool_use") continue;
        const target = part.input.command ?? part.input.file_path ?? part.input.pattern ?? "";
        calls.set(part.id, `${part.name} ${String(target).replaceAll(`/private${workspace}`, ".").replaceAll(workspace, ".")}`.slice(0, 160));
      }
    }
    if (event.type === "user" && Array.isArray(event.message.content)) {
      for (const part of event.message.content) {
        if (part.type !== "tool_result") continue;
        const text = textOf(part.content);
        loads.push({
          turn: contexts.size,
          label: calls.get(part.tool_use_id) ?? "",
          chars: text.length,
          components: components.filter((name) => new RegExp(`(^|\\n)(\\s*\\d+[\\t→])?# ${name}(\\r?\\n|$)`).test(text)),
        });
      }
    }
  }

  const result = events.find((event) => event.type === "result");
  const usage: Record<string, number>[] = Object.values(result?.modelUsage ?? {});
  return {
    contexts: [...contexts.values()],
    loads,
    totalInputTokens: result
      ? usage.reduce((sum, entry) => sum + (entry.inputTokens ?? 0) + (entry.cacheReadInputTokens ?? 0) + (entry.cacheCreationInputTokens ?? 0), 0)
      : null,
    contextWindow: usage.length ? Math.max(...usage.map((entry) => entry.contextWindow ?? 0)) : null,
    turns: (result?.num_turns as number) ?? null,
    costUsd: (result?.total_cost_usd as number) ?? null,
    models: Object.keys(result?.modelUsage ?? {}).sort(),
    output: String(result?.result ?? ""),
  };
}

function imports(source: string): string[] {
  const names = [...source.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']@acme\/ds["']/g)].flatMap((match) =>
    match[1].split(",").map((name) => name.trim().split(/\s+as\s+/)[0]),
  );
  return [...new Set(names)].filter(Boolean);
}

async function runOne(task: Task, setup: Setup, size: number, run: number): Promise<DisclosureRun> {
  const workspace = createWorkspace("full");
  applySetup(workspace, setup, size, distractors);
  const docsDir = join(workspace, "node_modules/@acme/ds/docs/components");
  const exported = JSON.parse(readFileSync(join(workspace, "node_modules/@acme/ds/data/exports.json"), "utf8")).exports;
  const components: string[] = exported.filter((entry: { kind: string }) => entry.kind === "component").map((entry: { name: string }) => entry.name);
  const docChars = Object.fromEntries(components.map((name) => [name, readFileSync(join(docsDir, `${name.toLowerCase()}.md`), "utf8").length]));
  if (readdirSync(docsDir).length !== size) throw new Error(`Expected ${size} component docs in ${docsDir}.`);
  const agentsMdChars = readFileSync(join(workspace, "AGENTS.md"), "utf8").length;

  const agent = await streamAgent(workspace, agentPrompt(task));
  const { output, ...stream } = readStream(agent.stdout, workspace, components);
  const score = await scoreWorkspace(workspace, task);
  const source = score.targetExists ? readFileSync(join(workspace, task.target), "utf8") : null;
  rmSync(workspace, { recursive: true, force: true });

  const checkPassed = agent.exitCode === 0 && score.targetExists && score.violations.length === 0;
  const intentPassed = score.targetExists && score.unmetIntent.length === 0;
  const retrieved = stream.loads.flatMap((load) => load.components);
  return {
    setup,
    distractors,
    size,
    task: task.id,
    run,
    passed: checkPassed && intentPassed,
    checkPassed,
    intentPassed,
    ...stream,
    loadedComponents: [...new Set(setup === "upfront" ? components : retrieved)].sort(),
    usedComponents: imports(source ?? "").filter((name) => components.includes(name)),
    docChars,
    agentsMdChars,
    source,
    error: agent.exitCode === 0 ? null : (output || agent.stderr).slice(0, 500),
  };
}

const table = (header: string[], rows: string[][]) =>
  [header, header.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");

function summarize(results: DisclosureRun[]): string {
  const ratio = tokensPerChar(results);
  const measured = new Set(results.map((result) => result.size)).size > 1;
  const lookalikes = results.some((result) => result.distractors === "lookalike");
  const tokens = (run: DisclosureRun, names: string[]) => Math.round(names.reduce((sum, name) => sum + run.docChars[name], 0) * ratio);
  const unused = (run: DisclosureRun) => run.loadedComponents.filter((name) => !run.usedComponents.includes(name));
  const cells = [...new Set(results.map((result) => result.size))]
    .sort((a, b) => a - b)
    .flatMap((size) => SETUPS.map((setup) => ({ size, setup, runs: results.filter((r) => r.size === size && r.setup === setup) })))
    .filter((cell) => cell.runs.length);
  const mid = (cell: (typeof cells)[number], value: (run: DisclosureRun) => number) => Math.round(median(cell.runs.map(value))).toLocaleString("en-US");
  const count = (cell: (typeof cells)[number], passed: (run: DisclosureRun) => boolean) => `${cell.runs.filter(passed).length} of ${cell.runs.length}`;

  const context = table(
    ["Components", "Setup", "Context at first turn", "Peak context", "Input tokens, all turns", "Turns", "Cost per run"],
    cells.map((cell) => [
      String(cell.size),
      cell.setup,
      mid(cell, (r) => r.contexts[0] ?? 0),
      mid(cell, (r) => Math.max(0, ...r.contexts)),
      mid(cell, (r) => r.totalInputTokens ?? 0),
      mid(cell, (r) => r.turns ?? 0),
      `$${(cell.runs.reduce((sum, r) => sum + (r.costUsd ?? 0), 0) / cell.runs.length).toFixed(4)}`,
    ]),
  );
  const outcome = table(
    ["Components", "Setup", "Component docs loaded", "Component docs used", "Unused doc tokens (estimate)", "Runs using a look-alike", "Passed ds check", "Passed check and intent"],
    cells.map((cell) => [
      String(cell.size),
      cell.setup,
      mid(cell, (r) => r.loadedComponents.length),
      mid(cell, (r) => r.usedComponents.length),
      mid(cell, (r) => tokens(r, unused(r))),
      count(cell, (r) => r.usedComponents.some((name) => LOOKALIKE_NAMES.includes(name))),
      count(cell, (r) => r.checkPassed),
      count(cell, (r) => r.passed),
    ]),
  );
  const perTask = table(
    ["Task", ...cells.map((cell) => `${cell.size} ${cell.setup}`)],
    [...new Set(results.map((result) => result.task))].sort().map((task) => [
      task,
      ...cells.map((cell) => {
        const mine = cell.runs.filter((r) => r.task === task);
        return `${mine.filter((r) => r.passed).length} of ${mine.length}`;
      }),
    ]),
  );

  return [
    "<!-- Generated by evals/disclosure.ts. Do not edit. -->",
    "# Progressive disclosure experiment",
    [
      `- Model: ${[...new Set(results.flatMap((r) => r.models))].join(", ")}`,
      `- Claude CLI: ${execFileSync(config.agent.command, ["--version"], { encoding: "utf8" }).trim()}`,
      `- Context window reported by the CLI: ${[...new Set(results.map((r) => r.contextWindow))].join(", ")}`,
      `- Runs: ${results.length}`,
      lookalikes
        ? `- Components beyond the real six are synthetic. Up to ${LOOKALIKE_NAMES.length} look like a real one but have a purpose no task needs. The rest are unrelated.`
        : "- Components beyond the real six are synthetic docs that no task needs.",
      `- Token estimates for docs use ${ratio.toFixed(3)} tokens per character, ${measured ? "measured from first turn context" : "as measured in the three-size run"}.`,
      "- Numbers are medians except cost per run, which is the mean.",
    ].join("\n"),
    `## Context\n\n${context}`,
    `## Docs and outcome\n\n${outcome}`,
    `## Passed check and intent, by task\n\n${perTask}`,
    "",
  ].join("\n\n");
}

const date = new Date().toISOString().slice(0, 10);
const baseName = `${date}-disclosure${distractors === "lookalike" ? "-lookalike" : ""}`;
let name = baseName;
for (let number = 2; !values.resume && existsSync(`${RESULTS_DIR}/${name}.json`); number++) name = `${baseName}-${number}`;
const file = values.resume ? fromRoot(values.resume) : `${RESULTS_DIR}/${name}.json`;
const results: DisclosureRun[] = values.resume ? JSON.parse(readFileSync(file, "utf8")).results : [];
const harnessSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();

function write(): void {
  mkdirSync(RESULTS_DIR, { recursive: true });
  writeFileSync(file, `${JSON.stringify({ generatedBy: "evals/disclosure.ts", harnessSha, agent: [config.agent.command, ...agentArgs].join(" "), results })}\n`);
  writeFileSync(file.replace(/\.json$/, ".md"), summarize(results));
}

const done = new Set(results.map((r) => [r.setup, r.size, r.task, r.run].join("|")));
const jobs = Array.from({ length: runs }, (_, index) => index + 1)
  .flatMap((run) => tasks.flatMap((task) => sizes.flatMap((size) => SETUPS.map((setup) => ({ task, setup, size, run })))))
  .filter(({ task, setup, size, run }) => !done.has([setup, size, task.id, run].join("|")));

console.log(`Running ${jobs.length} agent runs on ${model}, ${concurrency} at a time.`);
let stopped: DisclosureRun | undefined;
let finished = 0;
await inPool(
  jobs.map(({ task, setup, size, run }) => async () => {
    if (stopped) return;
    const result = await runOne(task, setup, size, run);
    if (result.error && !result.costUsd) {
      stopped ??= result;
      return;
    }
    results.push(result);
    write();
    console.log(
      `[${++finished}/${jobs.length}] ${result.passed ? "pass" : "FAIL"}  ${setup} ${size} ${task.id} #${run}  (context ${result.contexts[0]} → ${Math.max(...result.contexts)}, ${result.loadedComponents.length} docs, $${result.costUsd?.toFixed(3)})`,
    );
  }),
  concurrency,
);

if (stopped) {
  console.error(`Stopped: the agent did not run (${stopped.error}). Fix that, then rerun with --resume.`);
  process.exit(1);
}
console.log(`Wrote ${file} and its .md summary.`);
