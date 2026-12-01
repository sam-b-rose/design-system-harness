import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import config from "./config";
import { fromRoot, root } from "../scripts/repo";
import {
  agentCommandLine,
  inPool,
  parseAgentOptions,
  parseVariant,
  positiveInteger,
  runTask,
  VARIANTS,
  type RunResult,
  type Variant,
} from "./agent";
import { readBaseline, saveBaseline } from "./baseline";
import { intentResult, loadTasks, type Task } from "./tasks";

const RESULTS_DIR = fromRoot("evals/results");
const DEFAULT_GROUP = "basic";
const USAGE =
  "Usage: pnpm evals:matrix --models <id,id> --variants <name,name> [--runs <n>] [--concurrency <n>] [--include <matrix.json,...>] [--resume <matrix.json>] [--baseline-model <id>] [task-id...]";

const { values, positional: requested } = parseAgentOptions(process.argv.slice(2));
const list = (value: string | undefined) => (value ?? "").split(",").filter(Boolean);
const models = list(values.models);
const variants = list(values.variants).map(parseVariant);
const runs = positiveInteger(values.runs, 1, "runs");
const concurrency = positiveInteger(values.concurrency, 4, "concurrency");
const tasks = loadTasks().filter((task) => requested.length === 0 || requested.includes(task.id));

if (models.length === 0 || variants.length === 0 || tasks.length === 0) {
  console.error(USAGE);
  process.exit(2);
}

const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const harnessSha = git("rev-parse", "HEAD");
const HARNESS_PATHS = ["packages", "playground", "evals/config.ts", "evals/agent.ts"];
const harnessDirty = git("status", "--porcelain", "--untracked-files=no", "--", ...HARNESS_PATHS, "evals/tasks").length > 0;
const claudeVersion = execFileSync(config.agent.command, ["--version"], { encoding: "utf8" }).trim();

const taskById = new Map(loadTasks().map((task) => [task.id, task]));
const earlierRuns: Record<string, string> = {};

function promptChanged(sha: string, task: Task): boolean {
  const before = JSON.parse(git("show", `${sha}:evals/tasks/${task.id}.json`));
  return before.prompt !== task.prompt || before.target !== task.target;
}

function harnessChangedSince(sha: string): boolean {
  if (harnessDirty || git("diff", "--name-only", sha, "HEAD", "--", ...HARNESS_PATHS).length > 0) return true;
  const tasksThen = git("ls-tree", "--name-only", `${sha}:evals/tasks`).split("\n");
  return [...taskById.values()].some((task) => tasksThen.includes(`${task.id}.json`) && promptChanged(sha, task));
}

function loadMatrix(file: string): RunResult[] {
  const previous = JSON.parse(readFileSync(fromRoot(file), "utf8"));
  if (previous.harnessDirty || harnessChangedSince(previous.harnessSha)) {
    console.error(`The harness or a task prompt changed since ${file} was run at ${previous.harnessSha}. Rerun it.`);
    process.exit(2);
  }
  Object.assign(earlierRuns, previous.earlierRuns, { [file]: previous.harnessSha });
  return previous.results.map((result: RunResult) => {
    const task = taskById.get(result.task);
    if (!task) return result;
    const intent = intentResult(result.source, task);
    return { ...result, ...intent, passed: result.checkPassed && intent.intentPassed };
  });
}

const resumed = values.resume ? loadMatrix(values.resume) : [];
const included = [...resumed, ...list(values.include).flatMap(loadMatrix)];
const runKey = (result: { task: string; model: string | null; variant: Variant; run: number }) =>
  [result.task, result.model, result.variant, result.run].join("|");
const done = new Set(included.map(runKey));

const date = new Date().toISOString().slice(0, 10);
let fileNumber = 1;
const baseName = () => `${date}-matrix${fileNumber === 1 ? "" : `-${fileNumber}`}`;
while (existsSync(`${RESULTS_DIR}/${baseName()}.json`)) fileNumber++;
const name = values.resume ? basename(values.resume, ".json") : baseName();

const groupOf = (taskId: string) => taskById.get(taskId)?.group ?? DEFAULT_GROUP;
const modelOf = (result: RunResult) => result.model ?? "default";

const median = (numbers: (number | null)[]) => {
  const sorted = numbers.filter((value): value is number => value !== null).sort((a, b) => a - b);
  if (sorted.length === 0) return "n/a";
  const middle = Math.floor(sorted.length / 2);
  return String(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
};
const dollars = (amount: number) => `$${amount.toFixed(2)}`;
const totalCost = (results: RunResult[]) => results.reduce((sum, result) => sum + (result.costUsd ?? 0), 0);
const rate = (results: RunResult[], passed: (result: RunResult) => boolean) =>
  results.length === 0 ? "" : `${results.filter(passed).length} of ${results.length}`;
const table = (header: string[], rows: string[][]) =>
  [header, header.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
const code = (text: string) => `\`${text.replaceAll("|", "\\|").replaceAll("`", "'").slice(0, 120)}\``;

function cells(results: RunResult[]): { model: string; variant: Variant; results: RunResult[] }[] {
  const presentModels = [...new Set(results.map(modelOf))];
  return presentModels.flatMap((model) =>
    VARIANTS.flatMap((variant) => {
      const cell = results.filter((result) => modelOf(result) === model && result.variant === variant);
      return cell.length === 0 ? [] : [{ model, variant, results: cell }];
    }),
  );
}

function rateTable(results: RunResult[], passed: (result: RunResult) => boolean): string {
  const presentVariants = VARIANTS.filter((variant) => results.some((result) => result.variant === variant));
  const rows = [...new Set(results.map(modelOf))].map((model) => [
    model,
    ...presentVariants.map((variant) => rate(results.filter((result) => modelOf(result) === model && result.variant === variant), passed) || "–"),
  ]);
  return table(["Model", ...presentVariants], rows);
}

function costTable(results: RunResult[]): string {
  const rows = cells(results).map(({ model, variant, results: cell }) => [
    model,
    variant,
    median(cell.map((result) => result.turns)),
    median(cell.map((result) => result.seconds)),
    dollars(totalCost(cell)),
    dollars(totalCost(cell) / cell.length),
  ]);
  return table(["Model", "Variant", "Median turns", "Median seconds", "Total cost", "Cost per run"], rows);
}

function taskTable(results: RunResult[]): string {
  const columns = cells(results);
  const rows = [...new Set(results.map((result) => result.task))].map((task) => [
    task,
    ...columns.map((cell) => rate(cell.results.filter((result) => result.task === task), (result) => result.passed) || "–"),
  ]);
  return table(["Task", ...columns.map((cell) => `${cell.model} ${cell.variant}`)], rows);
}

function failureTable(results: RunResult[], groups: (result: RunResult) => { key: string; snippet: string }[]): string {
  const found = new Map<string, { runs: Set<RunResult>; cells: Set<string>; tasks: Set<string>; snippet: string }>();
  for (const result of results) {
    for (const { key, snippet } of groups(result)) {
      const group = found.get(key) ?? { runs: new Set(), cells: new Set(), tasks: new Set(), snippet };
      group.runs.add(result);
      group.cells.add(`${modelOf(result)} ${result.variant}`);
      group.tasks.add(result.task);
      found.set(key, group);
    }
  }
  if (found.size === 0) return "None.";
  const rows = [...found]
    .sort(([, a], [, b]) => b.runs.size - a.runs.size)
    .map(([key, group]) => [code(key), String(group.runs.size), [...group.tasks].join(", "), [...group.cells].join(", "), code(group.snippet)]);
  return table(["Failure", "Runs", "Tasks", "Model and variant", "Example"], rows);
}

const runProblems = (result: RunResult) => [
  ...(result.agentExitCode === 0 ? [] : [{ key: `agent exit code ${result.agentExitCode ?? "none (timed out or did not start)"}`, snippet: "" }]),
  ...(result.targetWritten ? [] : [{ key: "target file not written", snippet: "" }]),
];

function section(title: string, results: RunResult[]): string {
  return [
    `## ${title}`,
    `### Passed ds check and intent\n\n${rateTable(results, (result) => result.passed)}`,
    `### Passed ds check\n\n${rateTable(results, (result) => result.checkPassed)}`,
    `### Met every intent check\n\n${rateTable(results, (result) => result.intentPassed)}`,
    `### Turns, time and cost\n\n${costTable(results)}`,
  ].join("\n\n");
}

function summary(results: RunResult[]): string {
  const groupNames = [...new Set(results.map((result) => groupOf(result.task)))].sort();
  const groupSection = (group: string) => {
    const inGroup = results.filter((result) => groupOf(result.task) === group);
    const ids = [...new Set(inGroup.map((result) => result.task))];
    return section(`Tasks in the ${group} group (${ids.length}: ${ids.join(", ")})`, inGroup);
  };
  return [
    "<!-- Generated by evals/matrix.ts. Do not edit. -->",
    `# Eval matrix, ${date}`,
    [
      `- Harness: ${harnessSha}${harnessDirty ? " (with uncommitted changes)" : ""}`,
      `- Claude CLI: ${claudeVersion}`,
      `- Agent command: \`${agentCommandLine("<model>")}\``,
      `- Models reported by the CLI: ${[...new Set(results.flatMap((result) => result.models))].join(", ")}`,
      `- Runs: ${results.length}`,
    ].join("\n"),
    section("All tasks", results),
    ...(groupNames.length > 1 ? groupNames.map(groupSection) : []),
    `## Pass rate per task\n\n${taskTable(results)}`,
    `## Failures by ds check rule\n\n${failureTable(results, (result) => [
      ...runProblems(result),
      ...[...new Map(result.violations.map((violation) => [violation.rule, violation])).values()].map((violation) => ({
        key: violation.rule,
        snippet: violation.snippet,
      })),
    ])}`,
    `## Failures by unmet intent\n\n${failureTable(results, (result) =>
      result.targetWritten ? result.unmetIntent.map((check) => ({ key: `${result.task}: ${check.check}`, snippet: check.snippet })) : [],
    )}`,
    "",
  ].join("\n\n");
}

function write(results: RunResult[]): void {
  const report = {
    generatedBy: "evals/matrix.ts",
    date,
    harnessSha,
    harnessDirty,
    earlierRuns,
    claudeVersion,
    agent: agentCommandLine("<model>"),
    models: [...new Set(results.map(modelOf))],
    modelsReported: [...new Set(results.flatMap((result) => result.models))].sort(),
    variants: [...new Set(results.map((result) => result.variant))],
    runs,
    tasks: tasks.map((task) => ({ id: task.id, group: task.group ?? DEFAULT_GROUP })),
    results,
  };
  mkdirSync(RESULTS_DIR, { recursive: true });
  writeFileSync(`${RESULTS_DIR}/${name}.json`, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(`${RESULTS_DIR}/${name}.md`, summary(results));
}

const jobs = Array.from({ length: runs }, (_, index) => index + 1)
  .flatMap((run) =>
    tasks.flatMap((task: Task) => models.flatMap((model) => variants.map((variant) => ({ task, model, variant, run })))),
  )
  .filter(({ task, model, variant, run }) => !done.has(runKey({ task: task.id, model, variant, run })));
const results: RunResult[] = [...included];
let stopped: RunResult | undefined;
console.log(
  `Running ${jobs.length} agent runs (${models.length} models x ${variants.length} variants x ${tasks.length} tasks x ${runs} runs), ${concurrency} at a time${included.length ? `, plus ${included.length} earlier runs` : ""}.`,
);
await inPool(
  jobs.map(({ task, model, variant, run }) => async () => {
    if (stopped) return;
    const result = await runTask(task, variant, model, run);
    if (result.agentExitCode !== 0 && !result.costUsd) {
      stopped ??= result;
      return;
    }
    results.push(result);
    write(results);
    console.log(
      `[${results.length - included.length}/${jobs.length}] ${result.passed ? "pass" : "FAIL"}  ${model} ${variant} ${task.id} #${run}  (${result.problems} problems, intent ${result.intentMet}/${result.intentTotal}, ${result.turns ?? "?"} turns, ${result.seconds}s, ${result.costUsd === null ? "$?" : dollars(result.costUsd)})`,
    );
  }),
  concurrency,
);
write(results);
console.log(`\nWrote evals/results/${name}.json and ${name}.md. Total cost ${dollars(totalCost(results))}.`);
if (stopped) {
  console.error(
    `\nStopped: the agent exited with code ${stopped.agentExitCode} without running (${stopped.error}). Fix that, then rerun with --resume evals/results/${name}.json.`,
  );
  process.exit(1);
}

if (values["baseline-model"]) {
  const full = results.filter((result) => result.variant === "full" && result.model === values["baseline-model"]);
  if (full.length === 0) {
    console.error(`No full runs for ${values["baseline-model"]} to save as the baseline.`);
    process.exit(1);
  }
  saveBaseline(readBaseline(), full, date);
  console.log(`Wrote evals/baseline.json from ${full.length} full runs of ${values["baseline-model"]}.`);
}
