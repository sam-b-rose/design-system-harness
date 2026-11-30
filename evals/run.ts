import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fromRoot } from "../scripts/repo";
import {
  agentCommandLine,
  inPool,
  parseAgentOptions,
  parseVariant,
  positiveInteger,
  runTask,
  type RunResult,
} from "./agent";
import { comparedToBaseline, readBaseline, saveBaseline, taskRates } from "./baseline";
import { loadTasks } from "./tasks";

const RESULTS_DIR = fromRoot("evals/results");
const USAGE =
  "Usage: pnpm evals [--variant <none|docs|docs-cli|docs-cli-agents|full>] [--no-harness] [--runs <n>] [--concurrency <n>] [--save-baseline] [--model <id>] [task-id...]";

const { model, values, positional: requested, flags } = parseAgentOptions(process.argv.slice(2));
const variant = flags.includes("--no-harness") ? "none" : parseVariant(values.variant ?? "full");
const runs = positiveInteger(values.runs, 1, "runs");
const concurrency = positiveInteger(values.concurrency, 4, "concurrency");
const saveAsBaseline = flags.includes("--save-baseline");
const tasks = loadTasks().filter((task) => requested.length === 0 || requested.includes(task.id));

if (tasks.length === 0) {
  console.error(`No matching eval tasks. ${USAGE}`);
  process.exit(2);
}
if (saveAsBaseline && variant !== "full") {
  console.error("The team baseline records the full harness. Run --save-baseline with --variant full.");
  process.exit(2);
}

const baseline = variant === "full" ? readBaseline() : undefined;

function report(result: RunResult): RunResult {
  console.log(
    `${result.passed ? "pass" : "FAIL"}  ${result.task} #${result.run}  (${result.problems} problems, intent ${result.intentMet}/${result.intentTotal}, ${result.turns ?? "?"} turns, ${result.seconds}s, $${result.costUsd?.toFixed(2) ?? "?"})`,
  );
  return result;
}

console.log(`Running ${tasks.length} task(s) x ${runs} run(s) in the ${variant} setup with: ${agentCommandLine(model)}`);
if (variant === "full" && !baseline) console.log("No team baseline yet. Record one with --save-baseline.");
const jobs = tasks.flatMap((task) => Array.from({ length: runs }, (_, index) => async () => report(await runTask(task, variant, model, index + 1))));
const results = await inPool(jobs, concurrency);

const rates = taskRates(results);
console.log("");
for (const [task, rate] of Object.entries(rates)) {
  console.log(`${task}: ${rate.passed} of ${rate.runs} passed${comparedToBaseline(baseline, task, rate)}`);
}

const passedCount = results.filter((result) => result.passed).length;
const date = new Date().toISOString().slice(0, 10);
const models = [...new Set(results.flatMap((result) => result.models))];
const runName = [date, variant, model ?? ""].filter(Boolean).join("-");
let runNumber = 1;
while (existsSync(`${RESULTS_DIR}/${runName}-run${runNumber}.json`)) runNumber++;
const fileName = `${runName}-run${runNumber}.json`;
const output = {
  generatedBy: "evals/run.ts",
  date,
  variant,
  runs,
  agent: agentCommandLine(model),
  models,
  passed: passedCount,
  total: results.length,
  tasks: rates,
  results,
};

mkdirSync(RESULTS_DIR, { recursive: true });
writeFileSync(`${RESULTS_DIR}/${fileName}`, `${JSON.stringify(output, null, 2)}\n`);
console.log(`\n${passedCount} of ${results.length} runs passed ds check and intent. Wrote evals/results/${fileName}.`);

if (saveAsBaseline) {
  saveBaseline(baseline, results, date);
  console.log("Wrote evals/baseline.json.");
}
process.exit(passedCount === results.length ? 0 : 1);
